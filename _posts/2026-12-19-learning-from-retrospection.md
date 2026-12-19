---
title: "Learning from Retrospection: Retrospective Rewards for Reasoning Complexity"
date: 2026-12-19
permalink: /posts/2026/12/learning-from-retrospection/
excerpt: "Eight wrong answers can get the same score, even when one is a single edit away from a solution. In Learning from Retrospection, we trained a small Transformer to spot surprising steps inside those answers."
tags:
  - reinforcement learning
  - language models
  - reasoning
---

<link rel="stylesheet" href="{{ '/assets/css/retrospection.css' | relative_url }}">

Here’s a wrong answer with a good idea inside it. The game is to make 24 using two 3s and two 8s, each exactly once. I’ve done the hard part inside the parentheses. Can you fix the expression by changing just the first operator?

<figure class="lears-figure">
  <div class="lears-puzzle">
    <div class="lears-cards" aria-label="Cards in play"><span>3</span><span>3</span><span>8</span><span>8</span></div>
    <div class="lears-expression">8 <strong data-symbol>×</strong> (3 − 8 ÷ 3)</div>
    <div class="lears-operators" role="group" aria-label="Choose the first operator" hidden>
      <button type="button" data-op="+" aria-label="Add" aria-pressed="false">+</button>
      <button type="button" data-op="−" aria-label="Subtract" aria-pressed="false">−</button>
      <button type="button" data-op="×" aria-label="Multiply" aria-pressed="true">×</button>
      <button type="button" data-op="÷" aria-label="Divide" aria-pressed="false">÷</button>
    </div>
    <output aria-live="polite">8 × ⅓ = 8/3</output>
  </div>
  <figcaption><strong>The useful step survives the mistake.</strong> Whichever operator you pick, the parentheses give ⅓. How many thirds fit into 8? <span data-solution>Dividing 8 by ⅓ gives exactly 24. The fix costs no extra operations.</span></figcaption>
</figure>
<script type="module" src="{{ '/assets/js/retrospection.js' | relative_url }}"></script>

A verifier can tell me that the original expression missed the target. The feedback I’d give a student is more specific. *Keep the idea of making a third. Try a different way of using it.*

That distinction led Zihan Wang and me to a question about training language models. **If every attempt at a problem fails, can we still give the model a reason to try something different?** We called the project *Learning from Retrospection* (LeaRS).

## When eight wrong answers look identical

In our baseline, we sampled eight answers to the same question. We scored each for correctness and format. Group Relative Policy Optimization (GRPO) compares each score with the rest of its group and gives every token in that response the same relative score, called its *advantage*. [Shao et al., 2024](https://arxiv.org/abs/2402.03300)

Suppose all eight answers are wrong and all eight follow the requested format. Every score equals the group mean. The advantage is zero everywhere, whether an attempt repeated the same dead end or came within one operator of a solution.

One way to distinguish attempts is to count tokens. In one of our MATH experiments, we adapted a [length penalty from Arora and Zanette](https://arxiv.org/abs/2502.04463) that gave shorter correct responses a higher score. Average response length fell from **724 tokens to 75**. Accuracy fell from **76.05% to 41.80%**. How could we tell which steps were worth keeping?

## How predictable was the next step?

In [curiosity-driven reinforcement learning](https://proceedings.mlr.press/v70/pathak17a.html), an agent can earn a reward for visiting states it finds hard to predict. What would that look like inside a language model working through a problem?

Each token in an answer has a vector in the model’s final hidden layer. We trained a small, two-layer Transformer to read the vectors so far and predict the next one. The squared distance between its prediction and the actual vector, averaged over dimensions, gave us a measure of surprise at each step. A change of strategy might surprise the predictor. So might a mistake.

For my offline analysis, I sampled 32 responses per problem on MATH-500. I averaged the prediction errors within each reasoning trace, then compared that average with the other attempts by the same model on the same question. That way, a hard geometry problem got its own baseline. Zihan ran the corresponding analysis on the Game of 24. [MATH benchmark](https://arxiv.org/abs/2103.03874)

<figure class="lears-figure">
  <div class="lears-plots">
    <div>
      <strong>MATH-500</strong>
      <a href="{{ '/images/retrospection/math500.png' | relative_url }}"><img src="{{ '/images/retrospection/math500.png' | relative_url }}" width="887" height="857" loading="lazy" alt="For Qwen3-4B on MATH-500, the lower confidence bound on accuracy reaches about 0.8 around average prediction error and drops toward both tails."></a>
    </div>
    <div>
      <strong>Game of 24</strong>
      <a href="{{ '/images/retrospection/game24.png' | relative_url }}"><img src="{{ '/images/retrospection/game24.png' | relative_url }}" width="910" height="741" loading="lazy" alt="For Qwen3-4B on the Game of 24, the lower bound peaks just above average prediction error and falls sharply for the hardest traces to predict."></a>
    </div>
  </div>
  <figcaption><strong>Where did Qwen3-4B solve problems most reliably?</strong> Moving right means more surprise relative to other attempts at the same problem. The black line is the lower bound of a 99% confidence interval for accuracy. The pale bars count attempts. Both curves peak near the middle, where we also have much more data. Sparse tails make the bound less precise. From Figures 2a and 3a of our report.</figcaption>
</figure>

The curves gave us little reason to reward surprise everywhere. We tried a more specific hypothesis. After a failure, the model might benefit from exploring less familiar paths. Once it could solve the problem, it might benefit from making the solution easier to predict.

## Let the answer change the sign

We saved hidden states from recent attempts and trained the predictor on them. During a policy update, we smoothed prediction errors over a three-token window and standardized them across the tokens in all eight responses to the same prompt. We then adjusted the GRPO advantage at each token. [Training method](https://github.com/Beikewzh/Learning_from_Retrospection/blob/main/METHOD_ONLINE_RL.md#intrinsic-baselines) · [Reward implementation](https://github.com/Beikewzh/Learning_from_Retrospection/blob/main/research/intrinsic/reward_rule.py)

<figure class="lears-figure">
  <img class="lears-method" src="{{ '/images/retrospection/lears.webp' | relative_url }}" width="1340" height="1363" loading="lazy" alt="A language model generates an answer. A buffer stores its hidden states. A predictor learns from those states and supplies an extra training signal. The final answer determines whether to favor familiar or more surprising transitions.">
  <figcaption><strong>The same surprise has two possible effects.</strong> For a step that is unusually hard to predict, LeaRS raises its advantage if the answer is wrong and lowers it if the answer is right. For an unusually predictable step, the signs reverse. From Figure 1 of our report.</figcaption>
</figure>

For example, take a step whose smoothed prediction error is one standard deviation above the group mean. In the version that uses *tanh* to limit extreme values, that gives us tanh(1) ≈ 0.76. We add 0.76 times a small weight to the token’s advantage on failure and subtract it on success. Even when the eight external scores tie, individual steps can now get different updates.

## One extra token on average

We fine-tuned Qwen3-4B with LoRA and compared the models after 100 updates. My favorite control used response length again, this time with the same sign rule as LeaRS. A long answer earned a bonus on failure and a penalty on success. Every token in that answer received the same adjustment. Could the much more expensive predictor beat that simple rule?

<figure class="lears-figure">
  <table class="lears-results">
    <caption>Qwen3-4B accuracy after 100 updates, averaged over four runs</caption>
    <thead><tr><th scope="col">Training signal</th><th scope="col">MATH-500</th><th scope="col">Game of 24</th></tr></thead>
    <tbody>
      <tr><th scope="row">GRPO</th><td>76.05%</td><td>52.20%</td></tr>
      <tr><th scope="row">Length penalty on correct answers</th><td>41.80%</td><td>40.25%</td></tr>
      <tr><th scope="row">Prediction error</th><td>75.35%</td><td>53.30%</td></tr>
      <tr><th scope="row">Prediction error with tanh</th><td><strong>77.40%</strong></td><td>49.27%</td></tr>
      <tr><th scope="row">Length with tanh</th><td>77.13%</td><td><strong>53.57%</strong></td></tr>
    </tbody>
  </table>
  <figcaption><strong>The best signal changed with the task.</strong> On MATH-500, bounding prediction error with tanh gave us 1.35 percentage points over GRPO at 725 versus 724 tokens. On the 182 Game of 24 puzzles, that same variant lost 2.93 points. The length control had the highest mean there. Selected rows from Tables 2 and 3 of our report.</figcaption>
</figure>

On MATH-500, the run-to-run standard deviation in accuracy fell from 2.46 percentage points with GRPO to 1.24 with bounded prediction error. The length control came close at 1.38 points. With just four runs and a gap of 0.27 points between their means, I’d want more evidence before paying the extra cost of storing hidden states and training a predictor.

I keep coming back to the fraction in that first puzzle. We know exactly why ⅓ is useful. Our predictor only measures how surprising it was. To test whether those two things line up, I’d pause a failed attempt just before a surprising step and sample several new endings. Then I’d repeat the experiment with that step included, keeping the remaining token budget the same. **Does keeping the step make a correct ending more likely?** That’s the feedback I’d like to give the model.

## Project notes

I worked on *Learning from Retrospection: Retrospective Rewards for Reasoning Complexity* with Zihan Wang, mentored by Anirudh Buvanesh. I ran the offline MATH analysis and part of the reinforcement learning experiments on both tasks. Zihan ran the offline Game of 24 analysis and shared the MATH training runs. [Project code](https://github.com/Beikewzh/Learning_from_Retrospection)

<details class="lears-poster">
  <summary>View our project poster</summary>
  <a href="{{ '/images/retrospection/poster.webp' | relative_url }}"><img src="{{ '/images/retrospection/poster.webp' | relative_url }}" width="1500" height="2100" loading="lazy" alt="Photograph of our Learning from Retrospection poster, showing the training loop, both benchmarks and the initial MATH results. Open the full-size photograph."></a>
</details>
