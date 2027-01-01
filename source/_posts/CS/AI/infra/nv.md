---
title: Infra -- Nvidia计算单元和CUDA
date: 2026-12-07
updated: 2026-12-31
categories: [MLSys, Computing]
tags: [Infra, CUDA]
description: GEMM, Nvidia 计算卡的架构以及CUDA的相关库
cover: picture/chisa1.jpg
---

# Nvidia 计算单元

Nvidia GPU计算单元
- **SM**(Streaming MultiProcessor), GPU 中的基本计算单元, 包含不同精度的计算核心
- **SP**(Streaming Processor) -- CUDA core, SM 中负责计算的计算单元，由SM的调度机制分配使用
- 存储单元
    - Shared Memory 共享内存
    - L1/L2 Cache

SM共享计算卡内的 Global Memory, SM内有私有的 Shared Memory, cache 和 registor

硬件限制**单个线程最多只能分配255 个寄存器**

线程块是实现相似的计算逻辑的一系列线程的块，thread block 是线程实现协作和管理的基本单位，SM是其实现的硬件base, 一个SM内可以驻留多个 thread block, warp是线程块的进一步的细分单元，是计算实现的最小单位, 通过SIMT(共享指令处理不同数据)的方式并行计算，一个warp包含32条线程

warp 是编译时由 CUDA runtime 或者硬件自动创建的

```cpp
// 一维的block
// kernel创建了 1个grid, 每一个grid中有128个线程， 因此有4个warp
my_kernel<<<1,128>>>();

```



线程块可以创建为一维、二维和三维索引的线程块
```cpp
dim3 block1(256);

dim3 block2(16,16);

dim3 block3(16,16,1);
```

线程块的index实际仍然是一维连续存储的数组，但是不同维度的thread block的三维idx在指向线程时会自动flat，便于张量计算

**线程上下文**

Nvidia 线程的上下文和常见的操作系统的TCB直接由软件维护不同，线程的执行上下文直接由SM的硬件管理

![volta thread](/picture/infra/nv/volta_thread.png)

早于 Volta 的SIMT 线程管理是以 warp为单位管理线程上下文的，32个线程公用一组warp级的线程上下文信息，包括当前的PC，和函数栈S。这说明同一 warp 共享了同一发射的指令，那么当单一线程执行完计算后需要等待同 warp 其他的thread计算完成后才能进行下一个指令或者返回。线程的ALU、寄存器和数据是私有的，否则就无法实现并行计算的功能。



Nvidia Volta的SIMT 线程管理模型和 Pre-Volta不同的点在于将 PC 和 S的分配从warp级下降到了线程级，这样每一个线程可以执行不同的指令，比如一个线程可以等待另外一个线程的结果，这样也提高了可执行指令的流水线复杂度和灵活性。


Hopper 和 Blackwell 中，Block 外层还有一层更加大的线程管理单位 Cluster

![hopper thread](/picture/infra/nv/hopper_thread.png)

Hopper 和 Blackwell 的 thread cluster 内的 thread block 能通过 SM to SM network 实现更加高效的通信，而早期的block 级通信必须通过global memory 转发进行通信，shared memory 的片上聚合带宽通常远远快于 global memory, 通过 thread cluster 的 network 直接转发可以减少线程的通信开销

![hopper cluster](/picture/infra/nv/hopper_cluster_relay.png)

Nvidia线程对象自底而上的模型总结为

- Thread: 和OS的线程一样，单个指令执行的最小单位
- Warp: 32线程为一组的指令调度单位
- Block: 以SM为单位的物理资源调度和协作单位
- Cluster: 跨SM通信的单位
- Grid: 全局任务调度

Cluster 的私有内存空间是 SMem 间统一编址形成的，通过片上的SM to SM net硬件通信，采取NUMA架构管理内存编地

NUMA(Non-Uniform Memory Access) 每一个SM拥有其私有的地址空间，并通过互联访问其他SM的地址空间，remote SMEM的编址方式是 (高位SM号,SMem) 的二元组地址




## `__syncthreads` 和 `__syncwarp`

`__syncthreads` 是block 级别的线程同步， `__syncwarp` 是 warp 级的线程同步

![syncwarp](/picture/infra/nv/warp_sync.png)


## 数据搬运

计算卡的数据搬运实际设计多级、多个不同的速度等级的搬运和相应的buffer的考量，和CPU的 Cache 内外存的架构相似。

- CPU DRAM -(PCIe)- GPU HBM -- CPU和GPU之间通过PCIe进行IO通信，通常比较慢
- GPU HBM - GPU HBM (NVLink / PCIe) -- 计算卡间的全局显存通信
- GPU MEM - GPU L2Cache  -- 二级buffer
- GPU L2Cache - GPU SM -- 全局Cache和卡内的计算单元的私有缓存之间的交换，以及SM内部的寄存器的交换，这里的通信速度是最快的

CUDA提供的低级管理API
- `__pipeline_memcpy_async` -- 异步搬运任务
- `__pipeline_commit` -- 提交搬运任务
- `__pipeline_wait_prior()` -- 等待数据

# Parallel Reduction

![parallel_reduction](/picture/infra/nv/parallel_reduction.png)



# GEMM

## Ada 和 Blackwell 的sm 内寄存器的数量以及线程计算的寄存器分配

RTX 4060 和 Pro 6000 Blackwell 的单个sm 有$2^{16}$ 个寄存器，每一个寄存器大小为 $4B$ 最大存放 `FP32` 或者 `int`  的值

单个Tile 处理的理论大小受限于单个thread的寄存器分配大小

对于一个 $4\times 4$ 的tile， 它所需的寄存器
$$
4\times 4+ 8 =24
$$


## GEMM 的数据搬运，计算和写回

以分块 GEMM 为例，线程块将 A、B 的分块从全局显存搬到共享内存，线程再将操作数读入寄存器。沿 K 维逐块计算时，部分和保留在累加寄存器中，最后通过 Epilogue 将结果写回全局显存。

```mermaid
%%{init: {"flowchart": {"curve": "linear", "rankSpacing": 24, "padding": 10}}}%%
flowchart TD
    input["全局显存 · A、B（HBM / GDDR）"] --> l2["L2 Cache"]
    l2 -->|"cp.async / TMA"| shared["共享内存 · Shared Memory"]
    shared -->|"ldmatrix / LDS"| regs["操作数寄存器 · Register File"]
    regs -->|"FMA / MMA"| compute["CUDA Core / Tensor Core"]
    compute --> acc["累加寄存器 · Accumulator"]
    acc -->|"部分和"| compute
    acc -->|"Epilogue"| output["全局显存 · 写回结果"]

    classDef memory fill:#e8f2ff,stroke:#3972b5,color:#163d6a
    classDef arithmetic fill:#fff2da,stroke:#bf781e,color:#734009
    classDef result fill:#e2f6ee,stroke:#22866a,color:#135744
    class input,l2,shared,regs memory
    class compute,acc arithmetic
    class output result
```

### Double Buffer

![GEMM 双缓冲的数据搬运与计算时间线](/picture/infra/nv/GEMM-Timeline.png)

Double Buffer 的理论模型和计组中IO的双缓冲区概念模型是相似的，通过一个缓冲区存储数据搬运的块，一个缓冲区用于实际的张量运算，从而提高流水线的利用率

单次传输的时间占用为搬运和计算的总时间开销的总和
$$
T = L+R+C
$$

- L: 从 Global Memory 搬运到 Shared Memory
- R: 从 Shared Memory 搬运到 Registor
- C: 从 Registor 写入Tensor Core并计算


理想情况下，load和 compute两段通过缓冲区overlay, 满足
$$
T' = \max (L,C) +R
$$
双缓冲区下的overlay

$$
T' = \max (L,R+C)
$$


# 不同代 Nvidia GPU的架构特性

## Hopper TMA

Ada/Ampere 通过PTX `cp.async` 实现 GMEM -> SMEM 而不借助中间 regs, 但是通常需要多线程，按照按给定字节寻址后搬运

Hopper 中从 GMEM 提交内容到 SMEM 的单线程搬运方式，能按照整个tile并由专门硬件进行搬运


# 浮点数精度和混合精度训练推理

nvidia ptx 中会使用 `e_m_` 表示某个精度, 比如 `e4m3` FP8

- `FP32` -- 经典IEEE754 的格式，8位阶数，23位尾数
- `TP32` -- 8位阶，10位尾数，在Tensor Core 中计算使用， FP32->TP32 会丢弃尾数精度
- `BF16`和`FP16` -- BF16 是 e8m7，表示的范围大但是精度低， FP16 是 e5m10, 表示的范围小但是精度高。 在实际的训练中的前向、中间梯度计算，优化器计算，以及logprob等通常使用 BF16 表示  
- 低精度如 FP8 FP4 通常在 FFN 中的linear 计算中出现的较多，涉及大规模GEMM的场景下






