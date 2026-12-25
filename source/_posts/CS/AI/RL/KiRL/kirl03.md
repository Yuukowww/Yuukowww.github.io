---
title: KiRL 开发日记03 -- 跨卡推理负载均衡
date: 2026-12-12
updated: 2026-12-12
categories: [MLSys, RL Infrastructure]
tags: [RL, RL Framework, KiRL, 负载均衡]
description: 记录双卡A800的RL实验的训推Nsight Profile 分析以及推理负载均衡方式
cover: picture/kasuga9.jpg
---

# 实验
在上次双卡实验中，因为训练权重分发通过`torch.save`,`torch.load`经由CPU中转，这导致了巨大的IO时间开销。通过CUDA IPC在卡内的FSDP进程和vLLM进程直接通信，直接减少了中间的通信时延，权重的同步时间从约45.49 秒降低到 0.71 秒。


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

## 当前的推理拓扑

```mermaid
flowchart TB
    P[Global Prompt Batch<br/>8 Prompts × 4 Trajectories]
    P --> S[Rank 0 · Slot Scheduler]
    S --> Q[Global Pending Queue<br/>32 Requests]

    subgraph GPU0["GPU 0"]
        W0[vLLM Worker 0]
        P0[Prefill]
        K0[KV Cache / GDN State]
        D0[Decode]
        W0 --> P0 --> K0 --> D0
        D0 --> K0
    end

    subgraph GPU1["GPU 1"]
        W1[vLLM Worker 1]
        P1[Prefill]
        K1[KV Cache / GDN State]
        D1[Decode]
        W1 --> P1 --> K1 --> D1
        D1 --> K1
    end

    subgraph GPU2["GPU 2"]
        W2[vLLM Worker 2]
        P2[Prefill]
        K2[KV Cache / GDN State]
        D2[Decode]
        W2 --> P2 --> K2 --> D2
        D2 --> K2
    end

    subgraph GPU3["GPU 3"]
        W3[vLLM Worker 3]
        P3[Prefill]
        K3[KV Cache / GDN State]
        D3[Decode]
        W3 --> P3 --> K3 --> D3
        D3 --> K3
    end

    Q --> W0
    Q --> W1
    Q --> W2
    Q --> W3

    style S fill:#bfdbfe,color:#172554
    style P0 fill:#fde68a,color:#172554
    style P1 fill:#fde68a,color:#172554
    style P2 fill:#fde68a,color:#172554
    style P3 fill:#fde68a,color:#172554
    style D0 fill:#bbf7d0,color:#14532d
    style D1 fill:#bbf7d0,color:#14532d
    style D2 fill:#bbf7d0,color:#14532d
    style D3 fill:#bbf7d0,color:#14532d
```

四卡 PD融合，分别推理(DP=4,TP=1,PP=1),每一张卡有四个slot，单个prompt 在推理时在单卡中单独prefill-decode

## PD分离

推理中 Prefill 实现了prompt的前向计算并存储KV，比如对于一个Query:
> What is the capital of China?

Prefill 阶段输入的6个token，embedding 后为 $X\in \mathbb R^{6\times h}$ 与$W_Q, W_K, W_V$ 相乘，并存储KV, 这其中发生了的是单步的矩阵乘法 $\mathbb{R}^{6\times r}\times \mathbb{R}^{r\times r}$，因此Prefill是计算密集型的任务。

Decode 阶段将每一个token embed后计算 $\mathbb R^{1\times r}\times \mathbb{R}^{r\times r}$ 的乘法, predict的新kv 值也存入KV Cache并进行下一个token的predict

对于 Qwen3.5-4B, $h=2560$,
- 单步Prefill 阶段 $X\in \mathbb R^{6\times h}, W\in\mathbb R^{h\times h}$, 总共的FLOPS
$$
F_{prefill} = 3\times 2\times 6\times h^2 = 235.9 \text{MFLOPs}
$$

- 单步Decode 阶段
$$
F_{decode} = 3\times 2\times h^2 = 39.3 \text{MFLOPs}
$$




### 异构PD分离的测试

[@mei2026coralcostefficientmultillmserving]

### Roofline Model

Roofline Model 用于分析计算瓶颈。

定义算术强度为平均搬运了1B, 会发生多少FLOPS运算
$$
I = \frac{F}{D}
$$

最小计算开销为
$$
T_{ComputeMin} = \frac{F}{P_{peak}}
$$
最小搬运开销为
$$
T_{MemoryMin} = \frac{D}{B_{mem}}
$$

那么一个步的最小时间为
$$
T_{min} = \max \left(\frac{F}{P_{peak}},\frac{D}{B_{mem}}\right)
$$

实际的计算FLOP上限是考虑计算上限和搬运上限的综合上限
$$
P_{true} = \frac{F}{T_{min}} = \min\left(P_{peak}, I B_{mem}\right)
$$



# 方案

明确了双卡卡间负载不均衡的原因后，构思出了两个方案
- 双卡基于卡内多Slot进行负载平衡
- 异步推理，类似于{% post_link  CS/AI/RL/verl/verl03 异步Trainer Buffer %} 的实现

