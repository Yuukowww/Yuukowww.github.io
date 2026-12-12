---
title: KiRL 开发日记03 -- 跨卡推理负载均衡
date: 2026-12-12
updated: 2026-12-12
categories: RL
tag: [RL,RL Framework,KiRL]
description: 双卡A800的RL实验的训推Nsight Profile 分析以及推理负载均衡方式
cover: picture/kasuga9.jpg
---

# 实验
在上次双卡实验中，因为训练权重分发通过`torch.save``torch.load`经由CPU中转，这导致了巨大的IO时间开销。通过CUDA IPC在卡内的FSDP进程和vLLM进程直接通信，直接减少了中间的通信时延，权重的同步时间从约45.49 秒降低到 0.71 秒。


添加了 Nsight NVTX Profiler后，再次进行了双卡A800 RL的实验，实验同时改动了单卡，实验发现更换A800后的单卡rollout的耗时明显提高，并出现了单卡持续等待的情况

![await](/picture/KiRL/KiRL03/2-A800-rollout-await.png)

在原始设置中，GRPO 组内的每一条 Prompt的最大输出长度为1024 tokens, 组内取4个trajectory 为一个 sample，那么单个组的最大输出token长度为4096

但是在本组测试中出现了双卡 A800的输出tokens长度差异巨大的情况，这导致了的单卡的厚尾等待

| Step | Rank 0 输出长度 | Rank 1 输出长度 | Rank 0 耗时 | Rank 1 耗时 |
|---:|---|---|---:|---:|
| 1 | 296, 709, 237, 258 | 759, 87, **1024, 1024** | 26.45 s | **38.16 s** |
| 3 | 472, **1024**, 162, 692 | 264, 125, 70, 67 | **44.61 s** | 11.40 s |
| 5 | 229, 179, 228, **1024** | **1024**, 231, **1024**, 216 | 39.50 s | **41.53 s** |

在Step3 出现了 Rank0输出2250tokens， 但Rank1只输出了526 tokens

# 方案

明确了双卡卡间负载不均衡的原因后，构思出了两个方案
- 双卡基于卡内多Slot进行负载平衡
- 异步推理，类似于{% post_link  source/_post/CS/RL/verl/verl03 异步Trainer Buffer %} 的实现

