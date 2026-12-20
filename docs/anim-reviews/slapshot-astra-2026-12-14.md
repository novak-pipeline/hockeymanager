# Slapshot review by GPT-6.3 Astra (via Codex CLI), 2026-12-14

Input: our shot_slap clip (frames 0-32, side + near-front, committed default skater) and the owner's Seedance reference take. Reference-only critique; verify every change with the jank meter and clip lint.

## 1. Biggest animation problems

**The fundamental problem is that our player lunges before he shoots.** The reference player coils, loads, explodes through the puck, then finishes over his front leg. Ours spends most of the shot already extended.

Angles below are approximate animation targets, not measured motion-capture data. The reference is opposite-handed to ours, so mirror the mechanics.

| Frames | Problem | Target pose / correction |
|---|---|---|
| **f0–4** | **Weak preparation.** The stance looks like a skating stride. The player never establishes a convincing shooting platform. | Skates 1.3–1.5 shoulder widths apart, knees flexed 35–45°, torso pitched forward 30–40°. Both blades planted. Start shifting 60–70% of weight onto the rear leg. |
| **f4–12** | **Premature weight transfer.** Biggest offender. By f8 the front knee is deeply compressed and the rear leg is almost fully extended. He's already spent his power before the downswing. | Keep the rear knee bent and hips over the rear skate throughout the wind-up. At the apex, roughly 70% rear-leg weight. Save the rear-leg extension for f14–21. |
| **f8–12** | **Wind-up is too low and horizontal.** The stick runs across the body like a baseball swing. The reference gets the blade well above shoulder height. | Raise the blade above helmet height, shaft approximately 40–55° above horizontal. Bottom glove around shoulder height, top glove around lower chest. Maintain a bent top elbow. |
| **f8–16** | **Insufficient separation between hips and shoulders.** The upper body appears to turn as one rigid unit. There's little stored rotational energy. | At the apex, rotate shoulders 60–80° away from the target, pelvis 25–40°. Initiate the downswing with the pelvis, shoulders following 2–3 frames later, hands and blade last. |
| **f12–20** | **Downswing lacks acceleration.** f8 and f12 are nearly identical, followed by a large positional change. The swing reads like interpolation between poses. | Eliminate the apex hold. Let the hips reverse while the stick is still finishing its backswing. Accelerate continuously, covering roughly half the downward arc in the final 2–3 frames before impact. |
| **f16–24** | **Impact is unreadable.** The supplied crop hides the blade and puck, so actual ice contact cannot be verified. The upper body also lacks an obvious compression-and-release beat. | Around f20, drive the bottom hand down, pull the top hand toward the body, compress the front knee and strike the ice slightly behind the puck. Show shaft loading, then immediate recoil through release. |
| **f24–28** | **Follow-through freezes.** These poses look almost identical. The player rises abruptly and loses the aggressive forward lean. | Finish with 85–95% weight over the front skate, chest rotated toward the target, rear heel lifting naturally. Bottom arm extends toward the target, top elbow pulls back. Keep 20–30° forward torso lean. |
| **f28–32** | **Recovery is rushed.** The player snaps back toward a generic skating pose before the shot's momentum has dissipated. | Let the stick descend under momentum, shoulders unwind gradually, rear skate recover underneath the hips. Maintain the loaded front leg for another 5–8 frames before redistributing weight. |

The rear-leg-to-front-leg transfer and ice strike behind the puck are fundamental slapshot mechanics. [Hockey Québec shooting guidance](https://mahg.hockey.qc.ca/en/skills/) · [Hockey Canada shooting clinic guide](https://hmha.ca/Public/Documents/Coach%20Documents/Bench_Staff_Resources/Shooting_and_Scoring_Specialty_Clinic_Guide.pdf#page=6)

## 2. Timing at 30 fps

I'd extend the full animation to **42 frames / 1.4 seconds**, keeping gameplay release around f20.

| Phase | Ours, estimated | Recommended | Duration |
|---|---|---|---:|
| Load | f0–4 | f0–5 | 5 frames |
| Wind-up | f4–12 | f5–13 | 8 frames |
| Downswing | f12–20 | f13–19 | 6 frames |
| Impact and release | Between f20–24, uncertain | f19–21 | 2 frames |
| Follow-through | f24–28 | f21–30 | 9 frames |
| Recovery | f28–32 | f30–42 | 12 frames |

The reference is sampled at 4 fps and appears slowed down. Use it for pose relationships and sequencing. These timing targets are for a full-power, game-speed slapshot.

### Critical keyframes to author

| Frame | Pose |
|---|---|
| **f0** | Balanced shooting stance, blade on ice. |
| **f5** | Hips shifted back, rear knee compressed, shoulders beginning to coil. |
| **f10** | Stick passing shoulder height, chest turning away. |
| **f13** | Maximum wind-up. Blade above helmet. Hips beginning to reverse. |
| **f16** | Hips opening, shoulders chasing, blade still trailing. |
| **f18** | Hands driving down through waist height. Front knee absorbing weight. |
| **f19** | Blade strikes ice behind puck. |
| **f20** | Maximum shaft flex and downward pressure. |
| **f21** | Puck released, shaft recoils. |
| **f24** | Arms extending through target, rear leg unloading. |
| **f30** | Maximum follow-through, weight settled over front skate. |
| **f36** | Stick descending, torso beginning to square up. |
| **f42** | Controlled return to gameplay stance. |

If gameplay requires a 32-frame clip, blend the recovery into locomotion after f28. Protect the downswing and impact timing.

## 3. What screams robotic at broadcast distance

- **The f8–12 split stance.** Looks like a fencing lunge. This is the most obvious silhouette error.
- **The low backswing.** At broadcast scale, it could easily read as a sweeping pass or exaggerated wrist shot.
- **The two apparent freezes at f8–12 and f24–28.** The player appears to hit authored poses and wait.
- **Everything rotating together.** Pelvis, chest, arms and stick need overlapping motion.
- **The abrupt vertical pop after impact.** It kills the impression of mass and resistance.
- **No obvious stick loading or whip.** Even a brief, slightly exaggerated shaft bend would sell power.
- **The symmetrical reset.** A powerful shot should leave the player temporarily unbalanced toward the target.

## 4. Fix priority

1. **Rebuild the lower-body weight transfer.**
2. Raise the backswing above the helmet.
3. Introduce hip → shoulder → hand → blade sequencing.
4. Author ice contact, shaft flex and puck release at individual-frame resolution.
5. Remove the apparent pose holds and extend recovery.

**Don't start by polishing the wrists.** The lower body and stick silhouette are responsible for most of the visual failure. Fix those first and the shot should read substantially better even from the highest gameplay camera.

