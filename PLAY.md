# Nexora · Phase 7

## Run from an IDE

1. Extract the ZIP. Open the folder containing package.json in VS Code, WebStorm or another IDE.
2. Install Node.js 24 LTS from https://nodejs.org/ if needed. Restart your IDE after installation.
3. In the integrated terminal, run the following commands.

```sh
node --version
npm ci
npm run dev
```

The first install needs internet access. Open the Local URL Vite prints, usually http://localhost:5173/. Keep the terminal running. Stop it with Ctrl+C. For later sessions, run npm run dev again. If Windows PowerShell blocks npm.ps1, select Command Prompt in the IDE terminal or use npm.cmd.

## Play the included build without installing packages

Open the dist folder with an IDE static server such as Live Server, or run the following from the project root if Python 3 is installed.

```sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Open http://127.0.0.1:8000/. Use python3 on macOS or Linux if necessary. Opening index.html directly from the file manager can block browser modules. The dist folder is a snapshot. Run npm run build after editing the source to refresh it.

## Test a phone on the same trusted Wi-Fi

After npm ci, run `npm run dev -- --host 0.0.0.0` and open the Network URL printed by Vite on your phone. This exposes the dev server to the local network. Use a private network and stop the process after testing. On a phone with its own IDE, you can instead serve the extracted dist folder locally with the IDE's HTTP server.

## Playtest

- Select Explore → Hero Civic Building to land. Walk with WASD or arrows, drag to look, hold Shift to sprint, Space to jump, Q to crouch, C to change view, and E to interact.
- On touch devices, move the stick while swiping the canvas. Use Run, Jump, Duck, View and the contextual Use button.
- Choose Sandy Coastline and enable Cycle. Look toward the horizon as the sky changes. N or the Night button switches manually.
- Try Performance → Economy on a slower device. High enables the short ocean ripples. Auto adapts to measured frame rate.
- Use a recent WebGL2 browser with hardware acceleration. Citizens use local scripts. No AI service is needed.
- Run npm test to check game logic and npm run build to type-check and bundle.

## Driving

Choose **Explore → Ember** or **Explore → Lagoon**. Each shortcut takes you beside that car at its current location. The other vehicles follow their traffic routes.

| Action | Keyboard | Touch |
| --- | --- | --- |
| Enter or exit when stopped | F | Enter or Exit |
| Accelerate | W or ↑ | Hold Gas |
| Steer | A / D or ← / → | Move the stick sideways |
| Brake and then reverse | Hold S or ↓ | Hold Brake / Rev |
| Stop without reversing | Hold Space | Hold Park |
| Change chase distance | C | View |
| Look around | Drag | Swipe |

Check the speed and gear at the bottom of the screen. D means forward, N means stopped, and R means reverse. The camera follows the direction of travel after you release a drag. To exit, hold the handbrake until stopped and press F or tap Exit. If all sides are blocked, move to a clearer spot. Fast travel parks your car where you left it for this session.

## Story · Welcome to Nexora

Select **Start story → Start mission** at the top left. The original Explore menu still works for free roaming. Open the gold objective tab for instructions, the objective list or **Retry checkpoint**.

1. Walk toward the diamond over Nia. Drag the view to look around. Shift or Run lets you sprint.
2. Press E or tap Use to talk. Read Nia’s message and choose Take keys.
3. Walk to Ember. Press F or tap Enter.
4. Drive straight along the boulevard through the gold ring at the intersection. Watch the traffic.
5. Slow down before the second ring. Hold Space or Park until the dashboard reads 0 km/h inside it. If you overshoot, reverse slowly.
6. Exit and walk to the gold marker at Studio 217. Press E or tap Use. The seven-second blackout is part of the story.

The phone unlocks Go home, Recall Ember and Replay. Recall parks Ember by the apartment and takes you to it. The rooftop message is a teaser. Your apartment key and phone access survive completion and replay. While replaying, finish the story again to reopen the phone menu.

The game saves after each objective in this browser on this address. Reopen the same URL and select **Resume story → Resume checkpoint**. Retry checkpoint also restores the vehicle if you lose it. If browser storage is unavailable, the journal says Session only.

## Phase 6 · Meeting the residents

Open **Citizens** and choose **Profile** for a daily schedule, trust and memories. Choose **Visit & talk** to travel to a resident. When walking nearby, press **E** or tap **Use**. Close with **Goodbye** or the × button.

Try asking Aisha about her work, then choose **Can I help?** Accept the radio, visit Kira and give it to her. Return to Aisha and report the delivery to unlock a personal story. All four residents have favors. Dismissing someone makes them wary until you apologize.

The directory shows outstanding deliveries. Relationships and favors are saved in the same browser for the same site and port. If storage is unavailable, progress lasts for the session. Conversations use written choices. AI remains paused.

## Phase 7 · Money, property and sound

Click or tap the **Cr** balance beside the story button. The wallet pauses gameplay while open. Scroll the Bank tab for the sound switch. Click, tap or press a key to activate sound. Your mute preference is saved.

- **Bank** starts with 100 credits. Drive 100 m for 30 credits, finish each citizen favor for 75, and complete Welcome to Nexora for 250. Prior completions count once. Replaying does not duplicate payouts.
- **Inventory** shows deliveries and keys. Coffee costs 15 credits. Drink one and use Shift or Run for a faster sprint for 60 seconds of real time.
- **Property** lists Studio 217, awarded by the first mission. A 200-credit parking space gives quick travel to the boulevard and Ember recall in free roam. A 450-credit café share adds 20 credits per 100 m driven.
- **Nexora Legend** requires both purchases, the studio, four finished favors and 1,000 m driven.

Use the same browser, address and port to keep local saves. Clearing site data removes them. Distance saves every 10 m and when leaving the page. Purchases and rewards save immediately. No account or AI service is needed.

## West Quay playtest

Use the same browser, host and port as before to see existing local saves. Run npm run dev from the project folder with Node 24. A production preview uses a separate browser storage origin when its port differs.

- Choose Explore → West Quay. Follow the road through the ridge to the beacon. Rain and mist cycle locally.
- After Welcome to Nexora, open ECHO. Use the travel buttons for the rooftop, Studio 217 and West Quay. Approach each marker on foot and select its action in the journal. The final choice persists in that profile.
- Open the credits button → Map to see a schematic, place a pin or travel. Mission guidance takes priority over pins. Pins can be placed over water. The map does not calculate a walkable route.
- Outside Welcome, choose Map → Start relay. Touch the first marker to start the timer. Run to the spillway, east side, tunnel exit and back to the start. Map → Cancel relay ends the run. The relay is session-only.
- Credits → Saves offers three local profiles. Slot 1 reads the original keys. Switching reloads the game. Use Save position while standing outdoors in free roam to store the last location, solar angle and parked car poses. Economy, relationships and story progress save independently. Reload does not undo purchases or story decisions. Export before the final choice to try both branches via an empty secondary slot. Only import trusted Nexora JSON exports.

### Verification remaining

Check the entire Welcome → ECHO journey on real desktop and mobile hardware, including both endings, driving handoffs, returning from the island, save reload and sustained performance in wet weather. The scene uses stylized geometry and local mist and rain. The additional city districts, full traversal and weather systems, cinematic production, complete vehicle and career expansion, full phone suite, advanced rendering passes, cloud services and multiplayer remain outstanding. Citizen AI remains paused.
## Phase 8 · Meridian

Choose Explore → Meridian. The gold car Citrine is parked next to the shuttle. Press F or Enter on the touch controls to drive. The shuttle uses E or Use and connects downtown, the airport and the harbor. Shuttles use travel transitions. Approach the North Ridge ladder or the rail south of Cedar Row and press E or Use for an animated crossing. Steering resumes on landing. Traffic lights are visual signals. The original traffic simulation stays in the original city.

Approach the front entrance on the south side of a building. Open the door, walk inside, then use the left counter, right chair or rear lift. Return to the illuminated terrace pad for the ride down. Move to stand up. Coffee purchases share the wallet and inventory. The buildings share a lobby layout.

Visit Glasswater and walk into the lake. Use Dive in deeper water and Surface to return. The lake, ridge cave, runway and villa district each hide a survey chip. Collected chips persist in your current profile. Swimming is confined to the lake and river. North Ridge has a graded road and tunnel. The rail south of Cedar Row supports vaulting.

Weather and seasonal foliage are local visual cycles. The Ultra preset enables a planar lake reflection on desktop. Keep Auto on for adaptive resolution and use Economy on slower devices. Sustained FPS on physical phones remains unverified.

The archive includes the built dist directory and source. Serve dist over HTTP or run npm ci and npm run dev with Node 24. Save data stays in the browser origin. Use the wallet export before moving to another host or port.

## Phase 9 · ECHO and jobs

Answer the rooftop call after Welcome to Nexora for a seven-second subtitled scene with Nia. Skip or Escape returns to the journal. Progress saves before the scene.

Open the credits button, then Map. Runway sprint requires a car. Pick up Citrine near the downtown shuttle, then follow the rings across the airport bridge. Glasswater rescue requires diving to the swimmer and returning to shore. Recover all four survey chips to expose Surveyors’ cache. The first checkpoint starts each timer. Use Cancel job to leave the active route. Jobs reset on reload.

## Phase 10 · Garage, camera and controls

Open the credits button for Garage, Gallery and Settings. Vehicle damage and fuel are stored with wallet progress. Refuel for 15 Cr and repair for 35 Cr. Garage service is available remotely. Reserve power keeps an empty vehicle mobile. Active headlights turn on at dusk.

Take a photo in Gallery to keep a HUD-free JPEG from the next rendered frame. The last four photos per slot live in local browser storage outside exported saves. Download to keep a copy. Battery saver caps rendering near 30 FPS on a 60 Hz screen. Standard gamepads support movement, looking, jump, use, vehicle entry and driving as listed in Settings. Menus still use mouse or touch.

## Phase 11 · Local multiplayer prototype

Run npm run multiplayer with Node 24 and open http://127.0.0.1:4188/ in separate browser profiles on this computer. With dist already built, node multiplayer.js starts the room without rebuilding. The game starts offline. Open the credits button, Room, Join room. Land at the same destination in each profile to see the other player. Use separate profiles to avoid competing writes to the same browser save. Use Leave room to disconnect.

The server accepts six temporary guests. Room messages and best times are held in memory. The server checks the five Runway sprint gates in order, independently of local job payouts. Other players are visual, with no shared collision, wallet, story or persistent state. The prototype is restricted to loopback. It has no account system, public matchmaking, voice, trading, cloud saves or production anti-cheat.

Run node --test for logic and local session tests. After npm run build, node verify-build.mjs verifies the production asset responses and runs the built worker with browser messaging emulated in Node. These tests do not measure device FPS.

## Revision 2 · Startup and West Quay

Auto begins with Economy, then tests frame headroom before promoting. A slow launch holds Economy for the session. Choose Balanced, High or Ultra in Performance to request richer materials on accelerated browsers. Software WebGL uses a simpler shading path. The timer measures initialization through the first render submission. It excludes navigation and bundle downloads.

The illuminated pad in the West Quay tunnel leads to the archive. Press E or Use, follow the strip lights to the terminal and read the logs. Return using the same lift. Complete or cancel active jobs before entering. Save outdoors.

## Meridian GT

In free roam, open Explore and choose Meridian GT · Race gate, or cross the checkered arch at the north end of Meridian Airport (34, 44.8). Finish active welcome or relay objectives first. The circuit opens automatically and waits for throttle.

Hold W or Up for gas, A/D or Left/Right to steer, S or Down to brake and Shift for DRS above 65 km/h. Draft behind a rival to recharge faster. Touch controls support simultaneous steering and throttle. P pauses and Escape exits. Finish three laps for 20–80 credits depending on position. Restart resets this race. Exit returns you to the airport. Move away from the gate before entering again.

