---
title: Infra -- GPU进程管理
date: 2027-01-01
updated: 2027-01-01
categories: [MLSys, Computing]
tags: [Infra, CUDA]
description: CPU进程的GPU驻留、上下文管理
cover: picture/koishi2.jpg
---

在CPU-GPU 架构中， 从CPU启动的进程实际仍然驻留在CPU中，而不是在GPU侧维护一个进程。

# CUDA 进程上下文

## 为CPU进程分配 CUDA context
CUDA context 包含分配的虚拟内存，下层的 cuda thread 的管理，包括block/ warp 级别的调度

### CUDA runtime

### 线程的内存管理

- 通过`cudaMalloc()` 分配的是GMEM 的堆
-  通过`__device__` 声明下分配的变量在 GMEM中, 通过`__shared__` 声明下分配的变量在 SMEM 中，如果没有装饰符且线程私有寄存器可以容纳分配的数据结构，则直接分配给线程的私有寄存器，否则分配给线程的 Local Memory
在 RTX4060 上的测试
```cpp

__device__ __noinline__ void inspect(...){...} // 非内联函数

float a = 1.0f; // 分配在寄存器中，直接寄存器寻址，无虚拟地址

// a1 分配在 local mem 中，但是需要取a1的值，说明a1 需要一个具体的地址的分配
float a1 = 2.0f;
inspect(&a1);


__shared__ float b = seed + 3.0f // 声明分配在SMEM中, 它会有一个长的general 指针和实际的 SMEM 地址 0x00000000

// 再声明一个 __shared__ SMEM对象

__shared__ float c = seed + 4.0f // SMEM地址在 0x00000004,
```


## 进程的 GPU资源分配

单个进程使用多个 GPU