# TransitPulse: Crowdsourced Bus Tracking

Minor Project, CSE VII Semester, MBM University Jodhpur (2026-27)
Team: Pranav Chawla (24UCSE4026), Vikas Kumar Meena (24UCSE4047)
Guide: Dr. Abhishek Gaur

Live demo: https://transitpulse-2ioq.onrender.com

## Screenshots

<img src="screenshots/home.jpeg" width="230"> <img src="screenshots/login.jpeg" width="230"> <img src="screenshots/live.jpeg" width="230"> <img src="screenshots/rewards.jpeg" width="230"> <img src="screenshots/accounts1.jpeg" width="230"> 

<img src="screenshots/dashboard.jpeg" width="230">

## What it does
Many cities have no GPS devices on their buses. TransitPulse lets passengers voluntarily share their location during a trip. The server combines these reports to estimate where each bus is and when it will reach a stop.

- Plan a trip: choose a pickup and a drop place, and get the buses that go there, ranked by total journey time (walk, wait, ride, walk)
- Live bus position and arrival time, with a confidence level (low, medium, high)
- Consent-based sharing: passengers start and stop location sharing themselves
- Report validation: old reports and reports far from the route are rejected
- Reward points for useful reports
- Operator dashboard with live buses, reporting activity and statistics (operators only)
- Search for any area or landmark in Jodhpur

## How the estimate works
1. Each GPS report is snapped to the nearest point on the route
2. Reports older than 30 seconds, or more than 150 m from the route, are discarded
3. Older reports are moved forward by speed x age
4. Reports that disagree with the median by more than 300 m are ignored as outliers
5. A weighted average (newer reports count more) gives the bus position
6. Confidence depends on how many reports agree
7. ETA = remaining distance to the stop / estimated speed

## Tech stack
HTML, CSS, JavaScript, Leaflet and OpenStreetMap, Node.js, Express, MongoDB Atlas, Socket.IO, browser Geolocation API, JWT and bcrypt for login.

## Run it locally
1. Install Node.js and create a free MongoDB Atlas cluster
2. Clone the repository and run `npm install`
3. Create a `.env` file:
   ```
   MONGO_URI=your-mongodb-connection-string
   JWT_SECRET=any-long-random-text
   ```
4. Start the server with `node server.js` and open http://localhost:3000
5. Make your account an operator: `node make-operator.js your@email.com`

### Demo mode
Real buses are not available for testing, so a simulator creates passengers riding every route:

    node simulate.js 2

(`2` is the number of simulated passengers per route.)
To run it against the deployed site, set `BASE` first: `$env:BASE="https://transitpulse-2ioq.onrender.com"`

## Data and limitations
- The routes and their end points come from the Jodhpur city bus guide. Place names and coordinates come from OpenStreetMap.
- Route paths follow the shortest road between stops, so they may differ from the exact path a bus takes. Intermediate stops can be refined in `routes.txt`.
- The moving buses in the demo are simulated. Everything after the location report (validation, estimation, ETA, rewards, dashboard) runs for real.
- Only direct buses are suggested (no transfers yet).

## Project structure
- `server.js`: Express and Socket.IO server
- `routes/`: API routes (auth, reports, stats, plan)
- `services/`: estimation engine (`tracker.js`) and trip planner (`planner.js`)
- `models/`: MongoDB models (User, Report)
- `public/`: web app (splash, login, home, dashboard)
- `build-routes.js`, `build-places.js`, `name-stops.js`: scripts that build the route and place data