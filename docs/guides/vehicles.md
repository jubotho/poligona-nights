# Vehicles: a new model or a new type

A **model** is one more car, lorry, bike or plane. It is data only. A **type** moves in a way
nothing in the game does yet, such as a hovercraft. It is engine work first, then data.

## A new model

| Model | Helper and file | Copy from |
| --- | --- | --- |
| car | `car({...})` in `src/data/sofiaCars.ts` | `octavia`, or `golf` for a hatchback |
| van or lorry | `heavy({...})` in `src/data/sofiaTrucks.ts` | `sprinter`, `atego` |
| articulated lorry | two `heavy({...})`: the tractor `tows`, the trailer is `towed` | `actros` with `curtainsider` |
| motorbike | `bike({...})` in `src/data/bikes.ts` | `mt09` |
| aeroplane | `plane({...})` in `src/data/planes.ts`, a stand in `src/data/airports.ts` | `c172` |

- Take the size, wheelbase and weight from the spec sheet, in metres and kilograms. No badges:
  the shape and the face say what it is.
- The helper gives the handling of its size or kind. Override only what differs (`drive` on a car,
  `ride` and `engine` on a bike). The scale of speed and pull is in the comments of each file.
- `weight` decides how often it is met. Planes are never in traffic.
- Optional parts are `features`, the keys of `VEHICLE_FEATURES_3D` in
  `src/render/three/vehicleModel.ts`. The renderer skips unknown names. `tests/registries.test.ts` rejects them.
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

**3. Physics.** Write a pure step in a new `src/entities/hoverRide.ts` and choose it by `d.hover` in
`Vehicle.update`, as `bikeRide.ts` and `flight.ts` are chosen.
- Read only the vehicle, its `input` and `dt`. No `Math.random`, no camera, no player.
- `PhysicsSystem.moveCars` runs for the server and for a browser running ahead, so the same code
  serves both. Never write a second version for the browser.
- Decide what ice (`v.ice`), rough ground (`v.surface`), an empty driver's seat and a wreck do to it.
- A vehicle that must move while nobody drives it needs a rule in `moveCars`, as `airborne` has.

**4. Extra state, only if step 1 needs it.** It must go through all of these, or the vehicle jumps on
other screens: `vehicleRow` in `src/net/snapshot.ts`, `VehicleRow` in `src/net/protocol.ts`,
`src/net/Mirror.ts` and `setCar` in `src/net/Prediction.ts`. The end of the row already means flight or
hose, depending on the vehicle.

**5. Everything that asks what kind it is:**

| What | Where |
| --- | --- |
| the model | a branch in `buildVehicle` (`vehicleModel.ts`), a file of its own like `planeModel.ts`, moved in `Actors3D.ts` |
| the camera | `src/render/three/CameraRigs.ts` |
| keys and phone buttons | `PlayerControls.drive`, `TouchMode` and `TOUCH_BUTTONS` in `src/data/phone.ts`, `src/game/TouchControls.ts` |
| missions (`by`) | `VehicleClass`, `vehicleClass` in `src/game/StoryHost.ts`, `TEXT.mission.vehicles`, `WRITERS.vehicleClasses` |
| stats | `VEHICLE_KINDS` and `kindOf` in `src/game/Tally.ts` |
| crashes and lost parts | `src/systems/CarDamage.ts`, `src/systems/CarParts.ts` |

Search `src/` for `def.bike` and `def.plane` to find the rest, and decide each one. Keep it out of
traffic (`trafficWeight: 0`) until `src/systems/VehicleAI.ts` can drive it.

**6. Tests and review.** Add `tests/hovercraft.test.ts` modelled on `tests/bikes.test.ts`: top speed,
turning, stopping, and *ridden again from its state, it rides the same*. Add a case to
`tests/prediction.test.ts` and a smoke step for getting in and driving off, phone included. Commit the
engine part before the models. It changes prediction, so it goes through `multiplayer` with an
independent review (`AGENTS.md`).
