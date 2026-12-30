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

{% post_link CS/AI/structure/gdn GDN %} 架构的输出头需要包含短前后信息，存在一个卷积头，通常卷积窗大小为 3/4 用于保持相邻的信息
$$
y = w_0 x_{3} + w_1 x_2 + w_2 x_1 + w_1 x_0
$$

学习到的卷积核参数形式视为线性组合时

| 卷积核权重 | 运算意义 |
|---|---|
| $[0.2,0.3,0.5]$ | 加权平均 |
| $[1/3,1/3,1/3]$ | 均值平滑 |
| $[0,-1,1]$| 一阶差分 |
| $[1,-2,1]$ | 二阶差分 |
| $[1,1,1]$ | 局部求和 |

卷积核大小取决于历史信息留存和 计算/存储 开销的 trade-off， 因此通常选择的大小为 3/4

在Tree Training 中，casual mask conv 的每一个token 是沿着前缀树向前寻找4个token 卷积，在逻辑想法上直接parent指针回溯是正确的，但是在实际的模型训练时不可能通过链表维护参数和输入token, 所以实际上会维护结点级别的前缀结点缓存，可以跨结点的读取可以通过缓存直接读取前缀内容。


## 显存受限下的 Tree Training

显存受限时，DFS 序列化后的前缀树可能无法在一次 Forward 中完成计算。因此，以 GPU 显存允许的最大 Token 容量为约束，在树节点边界处将前缀树划分为若干个连通子树，尽可能提高每个分区的 Token 容量利用率，减少 Forward 调用次数。

![prompt chunk](/picture/CS/tree-train/tree-chunk.png)

## 实验

### POR
$$
\mathrm{POR} = 1-\frac{N_{tree}}{N_{base}}
$$

表示树状前缀编码下的减少计算的token 数量占原始token量的比例

