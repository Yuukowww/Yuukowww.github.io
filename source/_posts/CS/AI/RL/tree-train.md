---
title: Tree Training -- Rollout前缀匹配优化
date: 2026-12-28
updated: 2026-12-28
categories: [MLSys, RL Infrastructure]
tags: [RL, RL Framework]
description: Rollout Trajectories 基于前缀的线性化优化方法，基于共享前缀树DFS去重
cover: picture/miku6.jpg
---

# Tree Training

在 RL 的训练集中，题目Prompt始终在多次Rollout 中的 Prompt Prefix 中，每一次Rollout 总会出现相同的前缀生成。这些生成的前缀在训练的前向中复用计算

```
p1: A B C D
p2: A B E
p3: A B F
```

三条prompt 商掉相同的前缀编码为一个前缀树


![三条 Rollout 共享前缀 A B，随后分别生成 C D、E 和 F](/picture/CS/tree-train/rollout-trie.svg)

DFS这个前缀树，结果为 A B C D E F, 在前向的 casual mask 中可以编码为
$$
\begin{pmatrix}
1&0&0&0&0&0\\
1&1&0&0&0&0\\
1&1&1&0&0&0\\
1&1&1&1&0&0\\
1&1&0&0&1&0\\
1&1&0&0&0&1
\end{pmatrix}
$$

这是 Tree Attention Mask, 在标准的Transformer 架构中，这样的 casual mask 再重新设置深度position， 已经能在一次前向中进行多条共享前缀的rollout的计算。FlashMask 能根据mask的区域简化实际的 masked product 的计算

和并查集的`parent` 数组的想法相似，我们可以通过存父结点id的方式区分不同的子树类。

```
input_ids    = [A, B, C, D, E, F]
position_ids = [0, 1, 2, 3, 2, 2]
parent       = [-1, 0, 1, 2, 1, 1]
```

计算token `[A,B,C,D,A,B,E,A,B,F]` --> `[A,B,C,D,E,F]` 再通过父结点token 相对偏移确定当前chunk 的索引

## GDN Casual Convolution 适配



## 显存受限下的 Tree Training

显存受限时，DFS 序列化后的前缀树可能无法在一次 Forward 中完成计算。因此，以 GPU 显存允许的最大 Token 容量为约束，在树节点边界处将前缀树划分为若干个连通子树，尽可能提高每个分区的 Token 容量利用率，减少 Forward 调用次数。

![prompt chunk](/picture/CS/tree-train/tree-chunk.png)



