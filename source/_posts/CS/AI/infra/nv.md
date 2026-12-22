---
title: Infra -- Nvidia计算单元和CUDA
date: 2026-12-07
updated: 2026-12-07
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

SM外部可调用编址空间 HBM

线程组warp通过SIMT(共享指令处理不同数据)的方式并行计算，一个wrap包含32条线程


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



