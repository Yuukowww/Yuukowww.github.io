---
title: KiRL 开发日记02 -- GPU进程间通信与 CUDA IPC
date: 2026-11-26
updated: 2026-11-28
categories: [MLSys, RL Infrastructure]
tags: [RL, RL Framework, KiRL, CUDA IPC]
description: CUDA IPC 以及 Pytorch相关接口
cover: picture/ameth1.jpg
---
# 遇到的问题
在双卡RTX Pro6000和H20 的RL测试中，单次rollout+训练阶段出现了显著的一段低GPU性能占用，单次训练的时间非常长。

![err](/picture/KiRL/KiRL02/err.png)


反向传播更新参数后，新参数的更新默认通过CPU发布权重，将新的模型参数分发给vLLM进行下一步推理，IO通信和CPU序列化造成了巨大的通信延时和性能开销。通过 CUDA IPC 可以将 训练进程(FSDP) 和 推理进程(vLLM) 卡内跨进程通信，减少了CPU中转的开销。

| 指标 | `/dev/shm` | CUDA IPC |
|---|---:|---:|
| 权重发布 | 45.49 秒 | **0.71 秒** |
| 整步 | 53.01 秒 | **8.41 秒** |


# CUDA IPC


![ipccommunication](/picture/KiRL/KiRL02/FSDP-vLLM-CUDA-IPC.png)

## vllm 推理侧的 IPC handle
vLLM 提供了五个IPC 相关class

- `IPCTrainerInitInfo`
- `IPCTrainerWeightTransferEngine`
- `IPCWeightTransferEngine`
- `IPCWeightTransferInitInfo`
- `IPCWeightTransferUpdateInfo `


## 参数切换的 Time–Space Trade-off

![KiRL、verl 与 slime 从训练发布权重到 rollout，再返回训练的流程](/picture/KiRL/KiRL02/policy-switch.svg)

以 KiRL 的 FSDP2 + vLLM（TP = 1）为例，每张卡只持有一部分训练参数，推理却需要完整副本。训练结束后，FSDP2 通过 `full_tensor()` 逐个聚合参数，再通过同卡 CUDA IPC 分桶传给 vLLM，由 `load_weights()` 写入推理副本。Rollout 结束后，训练进程可以直接复用原来的分片。

![同卡常驻和分阶段卸载在训练与推理阶段的单卡显存分配](/picture/KiRL/KiRL02/vram-tradeoff.svg)

**同卡常驻**用显存换时间。两侧状态同时占用显存，每步能省下卸载和回载的时间。上表中权重发布从 45.49 秒降到 0.71 秒，比较的是两种传输方式，不能直接当作常驻相对卸载的加速比。

**分阶段卸载**让当前阶段使用更多显存。训练时释放推理副本和 KV 缓存池，能给更大模型的参数、梯度和优化器状态留出空间。推理时卸载训练状态，腾出的显存可以分给 KV 缓存。在并发数和预留生成长度相同的情况下，就有机会容纳更长的 prompt。

选配置时还要检查切换瞬间的显存峰值。即使训练和推理各自都能放下，聚合完整参数时，训练分片、通信缓冲区和推理权重也可能同时占用显存。
