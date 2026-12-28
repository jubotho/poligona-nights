# Vehicles: a new model or a new type

A **model** is one more car, lorry, bike or plane. It is data only. A **type** moves in a way
nothing in the game does yet, such as a hovercraft. It is engine work first, then data.

## A new model

| Model | Helper and file | Copy from |
| --- | --- | --- |
| car | `car({...})` in `src/data/sofiaCars.ts` | `octavia`, or `golf` for a hatchback |
| van or lorry | `heavy({...})` in `src/data/sofiaTrucks.ts` | `sprinter`, `atego` |
| articulated lorry | two `heavy({...})`: the tractor `tows`, the trailer is `towed` | `actros` with `curtainsider` |
| city bus | `heavy({...})` with a `bus` shape and a `round` in `src/data/buses.ts` | `conecto` with `conecto_rear` |
| dustcart, or another working vehicle | `heavy({...})` with a `round` in `src/data/cityService.ts` | `dustcart` |
| motorbike | `bike({...})` in `src/data/bikes.ts` | `mt09` |
| bumper car | `bumperCar({...})` in `src/data/bumperCars.ts` | `dodgem` |
| aeroplane | `plane({...})` in `src/data/planes.ts`, a stand in `src/data/airports.ts` | `c172` |

- Take the size, wheelbase and weight from the spec sheet, in metres and kilograms. No badges:
  the shape and the face say what it is.
- The helper gives the handling of its size or kind. Override only what differs (`drive` on a car,
  `ride` and `engine` on a bike). The scale of speed and pull is in the comments of each file.
- `weight` decides how often it is met. Planes are never in traffic.
- Optional parts are `features`, the keys of `VEHICLE_FEATURES_3D` in
  `src/render/three/vehicleModel.ts`. The renderer skips unknown names. `tests/registries.test.ts` rejects them.
- Missions and stats read what it is from its body, through `src/data/vehicleProfile.ts`. When the body
  misleads, such as a pickup drawn as a `truck`, set `category: 'car'` on its entry. Looks and physics stay the same.
- For sale: one `car(...)` line in `SHOPS` (`src/data/shops.ts`).
- Never name the id in engine code. `tests/architecture.test.ts` checks it.

**See it:** `npm run showroom -- octavia,golf 6 paint` puts pictures in `.smoke/showroom/`. For a
bike add `ridden` or `lean`. The line-up is spaced for cars, so look at a plane in the game. To
drive any model, open `http://localhost:5173/?solo=1&google=off` under `npm run dev`, start a game, get
out of the car and run:

```js
const p = __me.player
__game.spawnVehicle('golf', p.x + 60, p.y, 0)   // 14 px to a metre
```

The engines are heard on `soundlab.html`.

**Tests:** `vehicleShape` (silhouette against the real size), `vehicleDrive`, `bikes`, `planes`
and `hitches` in `tests/`.

## A new type: a hovercraft

Nothing here exists yet. The example shows the path that bikes and planes took.

**1. Decide its state first.** A bike's lean is worked out from its wheel and speed, so a bike
sends nothing extra. A plane's height cannot be, so it has `Vehicle.flight` and a longer row.
A hovercraft at a fixed height that slides sideways needs only `vx`, `vy`, `angle` and `spin`,
which every vehicle already sends. Choose that if you can.

**2. Data.** Add an optional `hover?: HoverStyle` to `VehicleDef` (`src/data/vehicles.ts`). Put the
style, its tuning, a `hover({...})` helper and the models in a new `src/data/hovercraft.ts`, and join
the list in `VEHICLES`.

**3. Physics.** Write the step as `(v, dt) => void` in a new `src/entities/hoverRide.ts`, as `fly` in
`flight.ts`. Add `'hover'` to `movement` in `src/data/vehicleProfile.ts`, return it for `d.hover`, and
join the step in `MOVES` (`src/entities/Vehicle.ts`). A vehicle picks its step once, when it is built.
- `Vehicle.update` runs the timers and the hose first, then the step. Keep what every kind has there.
- Something on wheels that only pulls or steers differently needs no step of its own: give it a
  `Handling` in `src/entities/groundRide.ts`, which cars and bikes share.
- Import `Vehicle` there with `import type`, or the modules load each other in a circle.
- Read only the vehicle, its `input` and `dt`. No `Math.random`, no camera, no player. Allocate nothing.
- `PhysicsSystem.moveCars` runs for the server and for a browser running ahead, so the same code
  serves both. Never write a second version for the browser.
- Decide what ice (`v.ice`), rough ground (`v.surface`), an empty driver's seat and a wreck do to it.
- A vehicle that must move while nobody drives it needs a rule in `moveCars`, as `airborne` has.

`RECORDED` in `tests/vehicleDrive.test.ts` pins where one vehicle of each kind ends up. Add a row for the
new type. Change a row only when its physics is meant to change.

**4. Extra state, only if step 1 needs it.** It must go through all of these, or the vehicle jumps on
other screens:
- `VehicleRow` in `src/net/protocol.ts`: the type.
- `src/net/vehicleRow.ts`: `vehicleRow` writes the row, `VR` names the place of each field. On and off
  is a bit of `VF` (`protocol.ts`), set in `vehicleFlags`.
- `src/net/Mirror.ts`: how others see it, drawn a moment in the past.
- `setCar` in `src/net/Prediction.ts`: the exact state a browser moves it on from.

Read a field as `row[VR.bank]`, never by its number. The end of the row already means flight or hose,
depending on the vehicle, so those names share places: check `v.flight` or `v.hose` first. Add the new
type to `tests/vehicleRow.test.ts`, which pins the rows and what both readers make of them.

**5. Everything that asks what kind it is:**

| What | Where |
| --- | --- |
| the model | a branch in `buildVehicle` (`vehicleModel.ts`), a file of its own like `planeModel.ts`, moved in `Actors3D.ts` |
| the camera | `src/render/three/CameraRigs.ts` |
| keys and phone buttons | `PlayerControls.drive`; `Doing` in `src/data/doing.ts` with its line in `src/game/Doing.ts`; `TOUCH_BUTTONS` in `src/data/phone.ts`, `src/game/TouchControls.ts`; the keys' rows in `KEY_HINTS` (`src/data/hints.ts`) |
| its profile | `vehicleProfile` in `src/data/vehicleProfile.ts`: `movement`, `questClass`, `statsKind` and `netTail`. `movement` chooses the physics (step 3). `netTail` only describes: the row is still written in step 4 |
| missions (`by`) | `VehicleClass` in `src/data/quests.ts`, `classOf` in `vehicleProfile.ts`, `TEXT.mission.vehicles`, `WRITERS.vehicleClasses` |
| stats | `VEHICLE_KINDS` and `STATS_KIND` in `vehicleProfile.ts` |
| crashes and lost parts | `src/systems/CarDamage.ts`, `src/systems/CarParts.ts` |

Search `src/` for `.bike`, `.plane` and `.flight` too. Check which assumptions about other vehicles apply. Keep it out of
traffic (`trafficWeight: 0`) until `src/systems/VehicleAI.ts` can drive it.

**6. Tests and review.** Extend the expected movement, class and network tail in
`tests/vehicleProfile.test.ts`. Check the first new model there. Add `tests/hovercraft.test.ts`
modelled on `tests/bikes.test.ts` for top speed,
turning, stopping, and *ridden again from its state, it rides the same*. Add a case to
`tests/prediction.test.ts` and a smoke step for getting in and driving off, phone included. Commit the
engine part before the models. It changes prediction, so it goes through `multiplayer` with an
independent review (`AGENTS.md`).
