# Gradient descent

Review: unreviewed
Keywords: learning rate, step size, slope, loss, optimization, machine learning, training, local minimum

## In short

A way to make something less wrong, one small step at a time. Work out which direction makes the error grow, then step the other way, and repeat.

## Facts

- Loss is a number for how wrong a model's predictions are. Training tries to make it as small as possible. [loss: Page summary]
- Mean squared error is one way to measure loss: square each miss, then take the average. [loss: Types of loss]
- Squaring removes the minus sign from a miss, and it makes big misses count more. [loss: Distance of loss; loss: Choosing a loss]
- Where the slope is negative, moving right lowers the function. Where it is positive, moving left does. So small steps go in the opposite direction to the slope. [book: 4.3, Gradient-Based Optimization]
- The next position is the current position minus the learning rate times the gradient. [book: 4.3, Gradient-Based Optimization]
- With many inputs, the gradient is the list of slopes, one for each input. [book: 4.3, Gradient-Based Optimization]
- If the learning rate is too low, training takes a long time. If it is too high, the model never settles and bounces around the best values. [rate: Learning rate]
- Where the slope is zero, it gives no information about which way to move, so gradient descent stops. [book: 4.3, Gradient-Based Optimization]
- A linear model's loss always has a single bowl shape, so when gradient descent settles, it has found the lowest loss. [descent: Convergence and convex functions]
- Deep learning functions may have many low points that are not the lowest. People generally accept one of those if its value is low enough. [book: 4.3, Gradient-Based Optimization]

## Common mix-ups

- "It always finds the lowest point." It can stop at a point that is only lower than the points right around it. [book: 4.3, Gradient-Based Optimization]
- "It changes the data to fit the model." It changes the model's numbers. The data stays the same. [descent: Exercise: Check your understanding]

## Ways to show it

- A ball on a hill in fog: you can feel the slope under you, but you can't see the bottom.
- Use the whole slope as the step, and watch the ball jump over the bottom. This shows why a step size is needed.
- Put a line fitted to dots next to the hill, so moving the ball also moves the line.

## Sources

- loss: [Google ML Crash Course: Loss](https://developers.google.com/machine-learning/crash-course/linear-regression/loss)
- descent: [Google ML Crash Course: Gradient descent](https://developers.google.com/machine-learning/crash-course/linear-regression/gradient-descent)
- rate: [Google ML Crash Course: Hyperparameters](https://developers.google.com/machine-learning/crash-course/linear-regression/hyperparameters)
- book: [Deep Learning, chapter 4 (Goodfellow, Bengio and Courville)](https://www.deeplearningbook.org/contents/numerical.html)
