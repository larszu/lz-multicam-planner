# LZ Multicam Planner

Check camera positions, focal length and framing before load-in: floor plan, 3D preview, shot list and a camera plan for the crew. Free in your browser.

[Product page](https://multicamplanner.zumpelars.de/en/) · [Downloads](https://multicamplanner.zumpelars.de/en/#product-status) · [Open the web app](https://larszu.github.io/lz-multicam-planner/).

New releases are subject to the applicable edition or licensing agreement. Redistribution and derived works need written permission. See [LICENSE](LICENSE).

[Previous technical guide (archived README)](https://github.com/larszu/lz-multicam-planner/blob/14c5e1a6b154dab9ecf82236b0762d91f29d646f/README.md)

## Technical documentation

**Source language:** `en` · German translation available.

[Features](docs/FEATURES.md) · [Plan import](docs/plan-import.md) · [iOS](docs/ios.md) · [Venue architecture](docs/venue-suite-architecture.md) · [Cable Planner integration](docs/MERGE_INTO_CABLE_PLANNER.md) · [Design references](docs/ideenquellen-239-240.md)

### Live blocking

Capture a reference in the sidebar, then move the host or a camera. Compare the reference, current framing and proposed framing. A blocked sightline to the head rules out an optical correction at that position. Check rig clearance and motor limits before applying. Applying a proposal ends aim following for that camera. Undo restores the whole batch. References last for the current session.

Use the walking path preview to compare all subjects at a waypoint time without moving them in the plan. If the head is hidden or outside the frame, the panel lists other assigned reference cameras with a clear view. For an obstruction it also tests raising a tripod or pedestal by up to 30 cm within its height limits. Return to the current plan to apply changes.

Choose **Compare camera views** to inspect the reference, current scene and proposed framing for each camera side by side. Proposals focus on the subject near eye height unless a distance or subject lock is active. The comparison itself does not change the plan.
