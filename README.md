<div align="center">

# Metric-VLA: Closing the Loop Between 3D Object Pose and Action

**Weihang Li**<sup>1,2</sup> · **Junwen Huang**<sup>1,2,3,†</sup> · **Muayad Chalabi**<sup>1</sup> · **Yuan Feng**<sup>1</sup> · **Yuming Li**<sup>1,5</sup><br>
**Junsheng Ding**<sup>1</sup> · **Yuan Tian**<sup>4</sup> · **Can Lin**<sup>1</sup> · **Slobodan Ilic**<sup>1,5</sup> · **Benjamin Busam**<sup>1,2</sup>

<sup>1</sup>Technical University of Munich · <sup>2</sup>MCML · <sup>3</sup>SavorCode · <sup>4</sup>Meta · <sup>5</sup>Siemens AG<br>
<sup>†</sup>Corresponding author

[![arXiv](https://img.shields.io/badge/arXiv-2611.37830-b31b1b.svg)](https://arxiv.org/abs/2611.37830)
[![Project Page](https://img.shields.io/badge/Project-Page-2b6cb0.svg)](https://colin-de.github.io/Metric-VLA/)
[![Code](https://img.shields.io/badge/Code-coming%20soon-lightgrey.svg)](#code-and-models)

<img src="assets/teaser.png" width="100%" alt="Metric-VLA teaser">

</div>

## TL;DR

VLA policies struggle with metric instructions such as *"move the bottle 10 cm to the right"*. Metric-VLA closes the loop between 3D object pose and action: a goal reasoner turns the instruction into a 3D object goal pose, two **object pose tokens** give the action expert the object's current pose and its remaining residual to the goal, and a CAD-free tracker updates both after every action chunk.

## Rollouts

<table>
  <tr>
    <td align="center" width="50%"><img src="assets/sim_remote_on_box.gif" width="100%"><br><sub><b>LIBERO-Pose · semantic</b><br><i>"Place the remote control on top of the box."</i></sub></td>
    <td align="center" width="50%"><img src="assets/sim_box_move_rotate.gif" width="100%"><br><sub><b>LIBERO-Pose · metric</b><br>translate and rotate the box, viewed from above</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="assets/rop_mug_between.gif" width="100%"><br><sub><b>ROP (real) · semantic</b><br>place the green mug between two objects (2× speed)</sub></td>
    <td align="center"><img src="assets/rop_bottle_move_rotate.gif" width="100%"><br><sub><b>ROP (real) · metric</b><br>move the bottle forward and left, then rotate it clockwise (2× speed)</sub></td>
  </tr>
</table>

More videos are on the [project page](https://colin-de.github.io/Metric-VLA/).

## Abstract

Vision-language-action (VLA) policies learn diverse manipulation skills from large-scale, task-oriented datasets, yet often struggle with metric instructions such as *"move the bottle 10 cm to the right"*. Following these commands requires tracking the object's motion and determining how much remains to reach the target, quantities that current VLAs typically leave implicit.
We present Metric-VLA, which closes the loop directly between 3D object pose and action. A goal reasoner combines visual grounding with geometric composition to translate the instruction into a 3D object goal pose. Two continuous pose tokens provide the action expert with the current pose of the commanded object and its remaining residual to the goal. After each action chunk, a CAD-free tracker fuses visual tracks with gripper kinematics to update the object pose and goal residual. The consequence of acting becomes the next condition for planning.
We evaluate metric instructions, spatial relations, and their compositions using the achieved object pose. For this, we introduce LIBERO-Pose and ROP to benchmark simulated and real robot actions. On LIBERO-Pose, Metric-VLA outperforms the strongest of seven learned baselines, raising overall success from 17.4% to 71.3%; on ROP, it improves over π<sub>0.5</sub> from 24.0% to 72.7%.

## Results

| Benchmark | Baseline | Metric-VLA |
| --- | --- | --- |
| LIBERO-Pose (simulation, 540 tasks) | 17.4% (Cosmos Policy, strongest of seven learned baselines) | **71.3%** |
| ROP (real Franka, 121 test cases) | 24.0% (π<sub>0.5</sub>) | **72.7%** |

## Code and Models

Code, model weights, and the LIBERO-Pose / ROP benchmarks will be released here. Watch this repository for updates.

## Citation

```bibtex
@article{li2026metricvla,
  title   = {Metric-VLA: Closing the Loop Between 3D Object Pose and Action},
  author  = {Li, Weihang and Huang, Junwen and Chalabi, Muayad and Feng, Yuan and
             Li, Yuming and Ding, Junsheng and Tian, Yuan and Lin, Can and
             Ilic, Slobodan and Busam, Benjamin},
  journal = {arXiv preprint arXiv:2611.37830},
  year    = {2026}
}
```
