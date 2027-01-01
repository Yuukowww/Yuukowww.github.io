---
title: Infra -- cuOps 中的算子实现
date: 2026-12-09
updated: 2026-12-26
description: 从GEMM的基本实现到 Transformer Decoder
categories: [MLSys, Computing]
tags: [Infra, CUDA, cuOps]
cover: picture/patchouli1.jpg
---

# GEMM 优化

矩阵乘即是对于两个输入矩阵的行列进行乘法
$$
C_{ij} = \sum_{k} A_{i,k} B_{k,j}
$$

根据 {% post_link CS/AI/infra/nv Nvidia 的计算线程架构 %} 单个线程能访问 SM中的私有内存。单个线程承担一个tile的矩阵块的乘法运算，它能分配指定大小的累加器组

GEMM 的一种基本优化思想是将大矩阵分块，以 Thread Block 为单位将输入矩阵的 Tile 从 GMEM 搬运至 SMEM，利用数据复用减少全局内存访问。各线程沿 K 维度在寄存器中累加乘积，最终将计算完成的输出 Tile 写回 GMEM。

```cpp
// 线程中的4*4累加器组
float acc[4][4] = {}

// 线程中的寄存器组
float a[4];
float b[4];

for (int k = 0; k < 128; k++){
    // 循环展开循环，编译器会将数据写入寄存器而不是Mem
    #pragma unroll
    // 写入a reg group
    for (int i = 0; i < 4; ++i){
        a[i] = A[128*i + k];
    }

    #pragma unroll
    for (int i = 0; i < 4; ++j){
        b[i] = B[k*128 + j];
    }
    // 计算矩阵乘
    #pragma unroll
    for (int i = 0; i < 4; ++i){
        #pragma unroll
        for (int j = 0 ; j < 4; ++j){
            acc[i][j] = fmaf(a[i], b[j], acc[i][j]);
        }
    }
    // 写回GMEM
    #pragma unroll
    for (int i = 0; i < 4; ++i){
        #pragma unroll
        for (int j = 0; j < 4; ++j){
            C[i*128+j] = acc[i][j];
        }
    }
}
```
一个 $n^2$ tile的计算线程所需的物理资源:
- $n^2$ 个累加器
- $2n$ 个寄存器



## 指令优化

### 乘加指令

FMA 是标量和向量的乘法指令，包含不同的修饰符
- `fma.rn` -- 符合IEEE754的舍入方式，舍入最近值，中点取偶
- `fma.rz` -- 向零舍入
- `fma.rm` / `fma.rp` -- 向负无穷/正无穷舍入

以及其他的修饰符指令

标量乘加的实现方式
```cpp
__device__ __forceinline__
float fma_f32(
    float a,
    float b,
    float c
){
    asm volatile(
        "fma.rn.f32 %0. %1, %2, %0;"
        : "+r"(c)
        : "r"(a), "r"(b)
        );
}
```

`__forceinline__` 会实现编译时期对asm 的指令的展开，将 PTX 转换为 SMSS后进行展开，然后顺序流水线发射

fma的基本形式是运算

$$
D=A\times B+C
$$
namespace是`fma.<修饰>.ctype.abtype a, b, c `


Ampere SM90 特殊提供了越界检查的 oob.f16x2  


Blackwell SM100/SM120 实际提供了
- f32x2 -- f32 dim2 vec 乘加
- f32.f16 -- FP32和FP16的乘 



### 访存优化

单次数据读取时可以通过 `float4` 一次性读取四个FP32，减少访存指令的数量
```cpp
float4 v = reinterpret_cast<const float4*>(src)[tid];
```

在 RTX 4060测试中， `float` 和  `float4` 分别对应指令 `LDG.E` 和 `LDG.E.128`, 后者在延迟增加小于50%的情况下读取四倍的数据量, 整体读取效率提升大于三倍

![ldg latency](/picture/infra/cuops/cuops-LDG-latency.png)


### 线程分配寄存器数目的优化

kernel launch时可以指定线程的数目，线程共享SM的寄存器。通常来说，设置线程均分寄存器能保证线程独立使用寄存器，但在此基础上增加线程数，提高occupancy 可以在编译层面优化流水线从而提高寄存器使用率

```cpp

__global__ void my_kernel(float* output){
    int tid = threadIdx.x;

    int warp_id = tid / 32;
    int lane_id = tid % 32;

    output[tid] = warp_id * 32 + lane_id;
}

// kernel<<<block数,block中的thread数>>>
```

一个CTX对应SM拥有 65536个寄存器，假设对于1个block 256个 thread，每一个thread 有256个寄存器，但线程寄存器只能分配255个。

一个thread tile $8\times 8$，大约需要 $64+16=80$ 个寄存器, 单个SM可以实现任务但是利用率低。

一个thread tile $16\times 16$ 约 $256+32 = 288$ 个寄存器，峰值寄存器数大于255，需要一些编译优化才能计算。

总的来说，tile的大小是数据复用率和寄存器、SMEM竞争的trade off的结果

### loop interchange
to be continued
# cuBLAS 和 cuTLASS





