---
title: "Learning from Retrospection: Retrospective Rewards for Reasoning Complexity"
date: 2026-12-19
permalink: /posts/2026/12/learning-from-retrospection/
excerpt: "After success, reduce redundancy. After failure, increase reasoning complexity to explore new approaches. We tested whether a language model could learn both behaviors from the outcome of each attempt."
tags:
  - reinforcement learning
  - language models
  - reasoning
---

<link rel="stylesheet" href="{{ '/assets/css/retrospection.css' | relative_url }}?v=2">

If I solve a problem in twenty lines, my next question is whether I could have done it in five. If I’ve spent twenty lines getting nowhere, I’m more willing to introduce a new variable, split the problem into cases, or try a construction that makes the algebra messier.

In *Learning from Retrospection* (LeaRS), Zihan Wang and I tested a training rule for language models inspired by that distinction. **After success, reduce redundancy. After failure, increase reasoning complexity to explore new approaches.**

<figure class="lears-figure">
  <div class="lears-intuition">
    <img src="{{ '/images/retrospection/success.jpg' | relative_url }}" width="829" height="739" alt="After success, a tangled reasoning path becomes a direct route to the same answer.">
    <img src="{{ '/images/retrospection/failure.jpg' | relative_url }}" width="733" height="786" alt="After failure, a straight path opens into a more complex search with several branches.">
  </div>
  <figcaption><strong>How much complexity is enough?</strong> A detour can help you discover a solution. Once you know the solution, you may be able to skip the detour. These sketches from our <a href="{{ '/files/learning-from-retrospection-poster.pdf' | relative_url }}">poster</a> show the two changes we wanted training to encourage.</figcaption>
</figure>

## Finding a solution and simplifying it

Try making 24 with two 3s and two 8s, using each number exactly once. Pairing each 8 with a 3 gets us close. (8 − 3) × (8 − 3) = 25.

What if we let intermediate results be fractions? We can make a third with 3 − 8 ÷ 3, leaving one 8 to work with. Pick the first operator below to finish the calculation.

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
  <figcaption aria-live="polite"><span data-explore><strong>After failure, expand the search.</strong> Work backward from 24. How many thirds fit into 8?</span> <span data-solution><strong>After success, remove the detours.</strong> The whole solution fits in one line, 8 ÷ (3 − 8 ÷ 3) = 24. You can skip the failed pairings and go straight to the fraction.</span></figcaption>
</figure>
<script type="module" src="{{ '/assets/js/retrospection.js' | relative_url }}?v=2"></script>

Both the near miss and the solution use three arithmetic operations. Allowing fractions made the search more complex by opening up a new family of expressions. Once we found the right one, we could leave the search out of the explanation.

## Measuring complexity inside the model

Counting tokens would miss much of that distinction. A model can spend a paragraph repeating a calculation or change its entire approach in a few words. We looked instead at how hard it was to predict the next step in the model’s internal reasoning.

Each token has a vector in the language model’s final hidden layer. We trained a small, two-layer Transformer to predict the next vector from the preceding ones. We used the mean squared prediction error as a proxy for reasoning complexity. A familiar calculation might be easy to predict. A change of strategy might be harder. The idea of using prediction error to encourage exploration comes from [curiosity-driven reinforcement learning](https://proceedings.mlr.press/v70/pathak17a.html).

Before using this signal for training, I sampled 32 responses to each problem in [MATH-500](https://arxiv.org/abs/2103.03874). I averaged the prediction errors within each attempt and compared that average with the model’s other attempts at the same problem. This gave each problem its own baseline. Zihan ran the corresponding analysis on the Game of 24.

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
  <figcaption><strong>Both curves peak at intermediate complexity.</strong> Moving right means higher prediction error relative to other attempts at the same problem. The black line shows the lower bound of a 99% confidence interval for Qwen3-4B’s accuracy. The pale bars count attempts. Fewer samples at either extreme widen the intervals. From Figures 2a and 3a of our report.</figcaption>
</figure>

Where should we aim on those curves? A fixed target would presume we already knew how complex a good solution should be. We tried using the outcome of each attempt to choose a direction instead.

## How the answer changes the reward for complexity

During training, we sampled eight responses to each prompt and scored them for correctness and format. Our baseline, [Group Relative Policy Optimization (GRPO)](https://arxiv.org/abs/2402.03300), compares each response’s score with the rest of the group. Every token in the response gets the same relative score, called its *advantage*.

LeaRS adds a small adjustment to that advantage. We trained the predictor on hidden states saved from recent attempts, smoothed its errors over a three-token window, and standardized them across all tokens in the eight responses. Once we knew the final answer, we could look back at each step.

- **On success**, we lowered the advantage of unusually hard-to-predict steps and raised it for more predictable ones. The aim was to favor a simpler route to the same answer.
- **On failure**, we reversed the signs. More complex transitions received a relative boost, giving the model an incentive to explore less familiar routes.

<figure class="lears-figure">
  <img class="lears-method" src="{{ '/images/retrospection/lears.webp' | relative_url }}?v=2" width="1979" height="1299" loading="lazy" alt="The model generates an answer and saves its hidden states. A predictor learns to forecast the next state. Prediction error supplies the complexity signal, and the final answer sets its sign.">
  <figcaption><strong>One step, two possible updates.</strong> Suppose a step’s smoothed prediction error is one standard deviation above average. Applying tanh to limit extreme values gives us tanh(1) ≈ 0.76. With a reward weight of η, the change to that token’s advantage is <strong>−0.76η on success</strong> and <strong>+0.76η on failure</strong>. <a href="https://github.com/Beikewzh/Learning_from_Retrospection/blob/main/METHOD_ONLINE_RL.md#intrinsic-baselines">Training method</a> · <a href="https://github.com/Beikewzh/Learning_from_Retrospection/blob/main/research/intrinsic/reward_rule.py">Reward implementation</a></figcaption>
</figure>

One consequence I like is that the rule still gives a training signal when all eight scores tie. If every response is correct and well formatted, GRPO assigns zero advantage throughout, while LeaRS still favors simpler reasoning. If all eight fail with the same score, the same mechanism encourages exploration.

## Could we get the same effect by counting tokens?

We fine-tuned Qwen3-4B with LoRA and compared the models after 100 updates. A [length penalty adapted from Arora and Zanette](https://arxiv.org/abs/2502.04463) favored shorter correct answers. On MATH-500, average response length fell by nearly 90%, and accuracy fell from 76.05% to 41.80%.

The more revealing comparison used length with **both** directions of our rule. A relatively long response earned a penalty on success and a bonus on failure. That gave every token in the response the same adjustment and let us test how much the predictor added.

<figure class="lears-figure">
  <table class="lears-results">
    <caption>Qwen3-4B accuracy after 100 updates, averaged over four runs</caption>
    <thead><tr><th scope="col">Training signal</th><th scope="col">MATH-500</th><th scope="col">Game of 24</th></tr></thead>
    <tbody>
      <tr><th scope="row">GRPO</th><td>76.05%</td><td>52.20%</td></tr>
      <tr><th scope="row">Length penalty on correct answers</th><td>41.80%</td><td>40.25%</td></tr>
      <tr><th scope="row">LeaRS with prediction error</th><td>75.35%</td><td>53.30%</td></tr>
      <tr><th scope="row">LeaRS with prediction error (tanh)</th><td><strong>77.40%</strong></td><td>49.27%</td></tr>
      <tr><th scope="row">LeaRS with length (tanh)</th><td>77.13%</td><td><strong>53.57%</strong></td></tr>
    </tbody>
  </table>
  <figcaption><strong>The best signal changed with the task.</strong> On MATH-500, bounding prediction error with tanh gave us 1.35 percentage points over GRPO at 725 versus 724 tokens. On the 182 Game of 24 puzzles, that same variant lost 2.93 points. The length control had the highest mean there. Selected rows from Tables 2 and 3 of our report.</figcaption>
</figure>

On MATH-500, the run-to-run standard deviation in accuracy fell from 2.46 percentage points with GRPO to 1.24 with bounded prediction error. The two-sided length control came close at 1.38 points, and its mean accuracy was only 0.27 points lower. With four runs, the advantage of training a separate predictor remains an open question.

What caught my eye was how little the average response length changed on MATH-500. A model could spend less effort on problems it already solves and explore more on problems it keeps missing. Those changes could cancel out in the average.

I’d test the two predictions separately. On problems the model already solves, does it repeat fewer calculations? On problems it keeps missing, does it try a wider range of strategies? In the 24 puzzle, I’d look for two moments. **When does the model first think to try fractions? And once it succeeds, when does it start going straight to the fraction?**

## Project notes

I worked on this project with Zihan Wang, mentored by Anirudh Buvanesh. I ran the offline MATH analysis and part of the reinforcement learning experiments on both tasks. Zihan ran the offline Game of 24 analysis and shared the MATH training runs.

[Project code](https://github.com/Beikewzh/Learning_from_Retrospection) · [Full poster (PDF, 1.2 MB)]({{ '/files/learning-from-retrospection-poster.pdf' | relative_url }})

<details class="lears-poster">
  <summary>Preview the poster</summary>
  <a href="{{ '/files/learning-from-retrospection-poster.pdf' | relative_url }}"><img src="{{ '/images/retrospection/poster.webp' | relative_url }}?v=2" width="1512" height="2268" loading="lazy" alt="Learning from Retrospection poster with the two outcome-dependent objectives, reward equations, benchmark plots and MATH results. Open the full PDF."></a>
</details>
