# Interview Prep Plan (Quant Roles)

This plan targets quant research / quant dev screens with emphasis on:
- probability and statistics
- algorithms and data structures
- Python fluency
- reasoning speed under pressure

## Weekly Structure (4 Weeks)

## Week 1: Probability + Core Coding Speed
- Probability drills daily (conditional probability, Bayes, expectation, variance, distributions)
- 1-2 timed coding problems/day (arrays, strings, hash maps, two-pointers)
- Project drill: explain your hypothesis and OOS design in under 2 minutes

Deliverable:
- 1-page probability cheat sheet
- 5-minute project walkthrough script

## Week 2: Statistics + Medium/Hard Algorithms
- Statistics drills (hypothesis testing, confidence intervals, regression diagnostics, bias/variance)
- Timed coding (heaps, binary search, prefix sums, sliding window, recursion/DP basics)
- Project drill: defend cost model, leakage controls, and capacity assumptions

Deliverable:
- Written answers for top 15 technical pushback questions

## Week 3: Quant Reasoning + Systems Depth
- EV/game-style problems (expected value optimization, stopping/decision problems)
- Coding: graphs/DP/greedy mix, focusing on clean implementation and testability
- Project drill: discuss failure modes and how you would productionize

Deliverable:
- 2 mock interviews (one probability-heavy, one coding-heavy)

## Week 4: Interview Simulation
- Full timed mock loops (45-60 min blocks)
- Rapid whiteboard style explanations of your project modules
- Review weak topics and error log; patch gaps only

Deliverable:
- Final project pitch + Q&A packet ready

## Daily Template (90-120 min)
1. 20-30 min probability/stats drill  
2. 35-50 min timed coding  
3. 15-20 min project defense Q&A aloud  
4. 10-15 min review log (mistakes, patterns, fixes)

## What to Practice for This Project

## 1) 30-second pitch
"This project tests whether regime-conditioning improves cross-sectional signal performance under realistic frictions using walk-forward OOS evaluation and robustness diagnostics."

## 2) 2-minute technical summary
Cover:
- feature set and regime labeling
- walk-forward design
- constraints/costs
- comparison baseline
- key diagnostics (CI, decomposition, sensitivity)

## 3) 5-minute deep dive
Cover:
- data pipeline and caching
- training/inference split and leakage controls
- why each risk constraint exists
- interpretation of Research Lab outputs

## Question Bank You Should Be Ready For
1. Why weekly rebalancing instead of daily/monthly?
2. How do you know regime-aware improvement is not noise?
3. Where can leakage still happen?
4. How sensitive are results to transaction costs?
5. What assumptions drive your capacity estimate?
6. Which regimes contribute most/least to alpha?
7. If one feature fails, what happens to performance?
8. What would you change first for production readiness?

## Coding Topics Priority
1. Arrays, hash maps, sorting
2. Binary search and interval problems
3. Trees/graphs traversal
4. Dynamic programming fundamentals
5. Heaps and streaming problems

## Probability/Stats Topics Priority
1. Conditional probability and Bayes
2. Expected value and variance decomposition
3. Normal/binomial/Poisson basics
4. Hypothesis testing and p-value interpretation
5. Confidence intervals and bootstrap intuition
6. Regression assumptions and residual interpretation

## Python Fluency Checklist
- Write vectorized pandas code safely
- Explain memory/performance tradeoffs
- Use tests and fixtures quickly
- Debug with small reproducible examples
- Communicate complexity clearly

## Progress Tracker
Track weekly:
- # probability problems solved
- # timed coding problems solved
- median coding completion time
- # mock interviews completed
- # project Q&A prompts answered cleanly

## Final Rule
Do not try to impress with feature count in interviews.  
Win by showing clear hypothesis framing, rigorous evaluation, honest limitations, and fast structured reasoning.
