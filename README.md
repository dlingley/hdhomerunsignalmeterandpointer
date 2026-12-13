# HDHomeRun Signal Monitor

A modern web application that replaces the discontinued HDHomeRun Signal Android app. This web app provides real-time signal monitoring, channel tuning, and device management for HDHomeRun devices in the United States, Canada, United Kingdom/EU and Australia.

## Features

- **Multi-Region Support**: Supports US/Canada (ATSC), UK/EU (DVB-T/T2) and Australia (DVB-T) broadcast standards with region-specific channel maps
- **Device Discovery**: Automatically finds HDHomeRun devices on your network
- **Real-time Signal Monitoring**: Live updates of signal strength, SNR quality, and symbol quality with dBm/dB estimates
- **Session Markers**: Each signal meter (strength, SNR, symbol quality) shows three reference points for the current channel: the live reading, a faded high-water mark showing the best reading so far, and a ▲ caret marking the starting reading from when the channel first locked. Hover over a meter to see Now / Start / Peak values.
- **Antenna Tuning Mode**: Monitor all tuners simultaneously with real-time graphs for optimal antenna positioning
- **U.S. Antenna Pointing Guide**: Find nearby licensed TV transmitters by address or coordinates, see their bearings on a map, and inspect terrain profiles and basic signal estimates
- **Direct Channel Tuning**: Quickly tune to specific channels with channel up/down controls
- **Multi-tuner Support**: Switch between tuners on devices that support multiple tuners
- **ATSC 3.0 Support**: Displays PLP and L1 information for NextGen TV broadcasts (US)
- **Watch Live TV**: Click to watch any detected program in your local media player (VLC, mpv, etc.) via M3U playlist, with right-click option to copy the stream URL
- **Program Detection**: Automatically shows available programs/PIDs on tuned channels
- **Progressive Web App**: Install on mobile devices for a native app experience
- **Responsive Design**: Works on both desktop and mobile devices
- **Modern UI**: Clean, dark theme interface with Material-UI components

## Screenshots Reference
Main Mode
<img width="929" height="1033" alt="image" src="https://github.com/user-attachments/assets/ba400c79-5cfe-4e51-bc7c-e9cc2239dc65" />


Antenna Mode
<img width="1084" height="1252" alt="image" src="https://github.com/user-attachments/assets/1fab4b4e-dc43-428c-9367-4324bb79d8df" />


The original Android app functionality has been recreated and enhanced with:
- Region selection (US / Canada / UK-EU / Australia) with appropriate broadcast standards
- Device selection dropdown
- Real-time signal strength, SNR quality, and symbol quality meters with dB conversion
- Session markers on each meter showing start point, peak (high-water mark) and current reading
- **Antenna tuning mode** - simultaneous monitoring of all tuners with real-time graphing (new!)
- Direct channel tuning with up/down controls
- Channel map selection (region-specific: US/CA broadcast/cable/HRC/IRC, UK-EU broadcast/cable or AU broadcast/cable)
- Data rate monitoring
- Program/PID listing for tuned channels with Watch buttons
- Watch live TV directly from the app using M3U stream URLs
- ATSC 3.0 advanced information display (US)
- Automatic reconnection after network interruptions

## Prerequisites

- Docker and Docker Compose
- HDHomeRun device(s) on your network
- Network access for device discovery (requires host networking mode)

### System Requirements

**Prebuilt Docker images are available for:**
- **x86_64** (AMD64) - Traditional desktops and servers
- **ARM64** (aarch64) - Raspberry Pi 4/5, Orange Pi, Banana Pi, and other ARMv8 SBCs

**Recommended hardware:** Raspberry Pi 4 or newer, or other ARMv8-based single-board computers. These provide:
- Low power consumption (perfect for 24/7 operation)
- Small form factor (can be placed near your antenna/HDHomeRun)
- More than sufficient processing power for signal monitoring
- Cost-effective dedicated hardware

**Other architectures:** If your CPU architecture is not among the supported ones, you can build the container yourself from source. A minimum of 4GB RAM is required for compilation.

The Docker image will automatically select the correct architecture for your platform.

## Installation & Setup

Pull the pre-built container from Docker Hub
https://hub.docker.com/r/petelombardo/hdhomerun-signal-web

OR

1. **Clone or download this project to your server**

2. **Build and start the container:**
   ```bash
   docker-compose up -d
   ```

3. **Access the web interface:**
   - Open your browser to `http://your-server-ip:3000`
   - The app will automatically discover HDHomeRun devices on your network

## Usage

### Normal Mode

1. **Device Selection**: Choose your HDHomeRun device from the dropdown
2. **Tuner Selection**: Select which tuner to monitor/control
3. **Channel Tuning**:
   - Enter a channel number and press the tune button or hit Enter
   - Use the Previous/Next buttons to step through channels
   - The app automatically detects channels tuned by other applications (e.g., tvheadend)
4. **Monitor Signal**: View real-time signal strength (dBm), SNR (dB), and symbol quality. Each meter also shows:
   - **Current**: the solid, color-coded bar
   - **High-water mark**: a faded bar behind it showing the peak reading since you tuned the channel
   - **Starting point**: a ▲ caret under the bar marking the first reading after the channel locked

   Hover over a meter for exact Now / Start / Peak percentages. The markers reset when you change channel, tuner or device, but stay in place through a brief loss of lock, so swinging the antenna won't wipe them. This makes it easy to tell whether an adjustment helped.
5. **View Programs**: See detected programs/PIDs and ATSC 3.0 technical details when available
6. **Watch Live TV**: Each detected program has a **Watch** button that downloads an M3U playlist file, which opens in your default media player (VLC, mpv, etc.) to stream live TV. Right-click the Watch button to **Copy Stream URL** to your clipboard for use in any application.
7. **Channel Map**: Select the appropriate channel map (US Broadcast is default)

### Antenna Tuning Mode

Perfect for aligning your antenna for optimal signal reception:

1. **Activate**: Click the satellite icon button next to the device selector
2. **View All Tuners**: See real-time signal data from all tuners simultaneously in a grid layout
3. **Monitor Symbol Quality**: Each tuner shows a color-coded badge:
   - **Green** (100%): Perfect signal lock - antenna is properly aligned
   - **Red** (<100%): Signal present but poor - keep adjusting
   - **Gray** (0%): No signal detected
4. **Watch the Graphs**: Side-by-side real-time graphs show:
   - **Signal Strength** (left): Overall signal power over last 60 seconds
   - **SNR Quality** (right): Signal-to-noise ratio over last 60 seconds
5. **Optimize Your Antenna**:
   - Prioritize getting Symbol Quality to 100% (green) on all tuned channels
   - Then maximize SNR quality for better reception in varying conditions
   - Signal strength helps with initial rough positioning
6. **Return to Normal Mode**: Click the satellite icon again

### Antenna setup

Choose the mounting style above the pointing guide. The default assumes the [ClearStream 2V quick-start guide](https://www.antennasdirect.com/cmss_files/attachmentlibrary/2020-PDF-QS/ClearStream-2V-wMount-Quick-Start--C2-V-CJM-.pdf) with its VHF kit clipped to the reflector. Select the separate bar option only for independently adjustable hardware. The browser remembers this choice. The comparison cards use tuned frequency to identify the band. Search for towers once per page load to add matched bearings to the cards. The two bar headings describe opposite ends of one horizontal dipole.

### Compare tuners

Open **Compare tuners** or visit `/?compare=1`. The app automatically loads up to four distinct broadcast frequencies ranked by saved scan strength. Tuners already on those frequencies stay in place. Active streaming targets and locked tuners are skipped. Select a different broadcast on a card to retune only that tuner. Shared subchannels use the same signal.

Choose **Improve**, then **Set live reference** before moving the antenna. The cards show live strength, quality, symbol quality and changes in percentage points. The guide flags other previously locked channels that lose lock, lose symbol quality or drop more than five quality points. Reset the baseline after accepting a new position. Returning to single-tuner mode stops the comparison and leaves the frequencies tuned.

### Named wiring tests

In Compare tuners, expand **Wiring tests**, name the setup, add optional notes, and choose **Record 60 seconds**. Keep all channels and wiring steady. The server takes 60 samples about one second apart, even if the phone disconnects. Keep the server running until the run finishes. A live reference is temporary and separate from saved tests.

The newest run is compared with the oldest by default. Pick any two saved runs to see differences by frequency in percentage points. Each frequency counts at most once per sample. A clean reading requires lock and 100% symbol quality. Unlocked readings count, while missing data is excluded and incomplete coverage flagged. These measurements describe tuner reception, not playback over Wi-Fi.

Raw samples and summaries are stored in the server user's ~/.local/share/antenna-runs directory. Set ANTENNA_RUNS_DIR to override it and mount persistent storage when using a container. Connected clients can read names and notes, so avoid private information.

## Rolling reception and weather

Expand **24-hour reception** below device selection and choose **Stations & weather**. Select up to eight broadcasts on one device. Coordinates are optional. If supplied, they are rounded to a tenth of a degree, shared with connected clients and sent to [Open-Meteo](https://open-meteo.com/) for model estimates of temperature, wind, cloud cover and precipitation. Changing the device or location resets the rolling history. Pause keeps recent history visible.

Once an hour the server samples each frequency five times, sequentially. It can observe an existing channel or briefly tune an idle slot. It checks for streams and reservations, skips lineup scans and defers new checks during named tests. If all slots are occupied, other stations have gaps. These short checks can miss interruptions between samples. The app works with the browser closed while the server stays awake. It does not wake the computer or backfill sleep gaps.

Choose a station, a 1-, 6- or 24-hour window, a reception metric and a weather overlay. Select a point or check time to see details. Precipitation covers a 15-minute interval. Repeated checks can share the same estimate. Dry and wet groups count clean samples separately and exclude unknown weather. Timing alone does not establish a cause. The server keeps rolling data in `reception.json` beside named runs and prunes it on new writes. Named runs remain separate.

### Network health

Each named run uses Linux iputils ping to sample the path from the server to the tuner twice per second. Missing ping support is shown as unavailable. The optional stream test uses free, locked tuners with a matching saved channel for approximately a minute. It can occupy tuners needed by a new recording. Video is discarded. The app attempts to restore idle tuners to their prior frequencies afterward.

Compare runs with the same channels and load. Combined Mbps measures delivered broadcast traffic, not maximum network capacity. Gaps longer than 500 ms are counted per stream. Tuner reception and stream startup can affect these results. The path to a separate phone or television may differ.

### U.S. Antenna Pointing Guide

Open **Antenna pointing guide (U.S.)**, enter a complete street address or latitude and longitude, and find towers. Check the matched address, select a transmitter on the map or in the station list, and aim toward the displayed **true-north** bearing. A magnetic compass needs the local magnetic declination correction. The map searches licensed FCC transmitter records within 160 km; a nearby record is not a guarantee of reception. RF channels are transmitter frequencies and can differ from virtual channel numbers shown on your TV.

**My channels only** shows checkmarked sites matched to the first online IPv4 tuner's lineup. Select a site to see its stations, subchannels and saved scan readings. A single transmitter can carry multiple virtual channels. Open circles mark other sites. A double outline marks the selection.

**Good-day picks** shows stars for stations in the extended tuner list on unused lineup frequencies within 25° of a matched transmitter and up to 1.6 times its distance. This rule suggests directions to try. Entries may be stale or disabled, and the list does not use live weather or signal measurements. Neither filter starts a scan or retunes the device.

The selected path's 31-point Open-Meteo ground-elevation profile compares sampled terrain, approximately corrected for Earth curvature, with a direct path when FCC transmitter height is available. Set your antenna height above ground for the comparison. Trees, buildings, terrain between samples, diffraction, and Fresnel clearance are not modeled. Maximum transmitter ERP, frequency and distance are also shown as an ideal free-space reference, not a received-power or coverage prediction. Directional transmitters may radiate less toward you. Fine-tune using the live symbol-quality and SNR meters.

This feature requires internet access. Address lookup sends the address to the [U.S. Census Geocoder](https://geocoding.geo.census.gov/); station lookup sends coordinates to the FCC. Each terrain lookup sends 31 coordinate pairs rounded to four decimal places to [Open-Meteo](https://open-meteo.com/en/docs/elevation-api) (Copernicus DEM). The map requests tiles from OpenStreetMap, which can reveal the viewed area and your IP address. This app does not intentionally save the address. Coordinates are limited to 18–72° N and 180–60° W; some U.S. territories and locations east of the antimeridian are not covered. Agency data or services may be unavailable or incomplete.

## Configuration

### Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `PORT` | Web server port | `3000` |
| `HDHOMERUN_DEVICES` | Comma-separated list of device IPs or hostnames to manually add (supplements auto-discovery) | *(empty)* |
| `HDHOMERUN_DISABLE_DISCOVERY` | Set to `true` to disable auto-discovery (use only manually specified devices) | `false` |

**Examples:**

```bash
# Add a specific device on a different subnet
HDHOMERUN_DEVICES=192.168.2.50

# Add multiple devices
HDHOMERUN_DEVICES=192.168.1.100,hdhomerun.local,10.0.0.25

# Disable auto-discovery and only use specified devices
HDHOMERUN_DISABLE_DISCOVERY=true
HDHOMERUN_DEVICES=192.168.1.100,192.168.1.101
```

**Docker Compose example:**
```yaml
services:
  hdhomerun-signal:
    image: petelombardo/hdhomerun-signal-web
    network_mode: host
    environment:
      - HDHOMERUN_DEVICES=192.168.2.50,192.168.2.51
      - HDHOMERUN_DISABLE_DISCOVERY=false
```

### Region Selection
Select your region (United States, Canada, United Kingdom/EU or Australia) to configure the app for your broadcast standard:
- **United States**: ATSC 1.0/3.0 broadcasts, channels 2-36
- **United Kingdom / EU**: DVB-T/T2 broadcasts, channels 5-60
- **Australia**: DVB-T broadcasts, VHF channels 6-12 (including 9A) and UHF channels 28-51

**Important**: You must have a region-appropriate HDHomeRun device:
- US models work with ATSC broadcasts
- EU models (HDHomeRun Connect Duo EU, etc.) work with DVB-T/T2 broadcasts
- Australian broadcasts need a DVB-T model (the EU/AU hardware)

### Channel Maps

**United States:**
- **US Broadcast**: Standard over-the-air channels
- **US Cable**: Cable TV channels
- **US HRC**: Harmonically Related Carrier cable
- **US IRC**: Incrementally Related Carrier cable

**United Kingdom / EU:**
- **UK/EU Broadcast**: Standard DVB-T/T2 over-the-air channels
- **UK/EU Cable**: Cable TV channels

**Australia:**
- **AU Broadcast**: Standard DVB-T over-the-air channels
- **AU Cable**: Cable TV channels

### Signal Quality Interpretation
- **Signal Strength**: Raw power level (aim for 80%+)
- **SNR Quality**: Signal-to-noise ratio (aim for 80%+)
- **Symbol Quality**: Error correction quality (should be 100% when properly aligned)

## Technical Details

### Architecture
- **Frontend**: React with Material-UI
- **Backend**: Node.js with Express and Socket.io
- **Communication**: REST API + WebSockets for real-time updates
- **HDHomeRun Integration**: Uses `hdhomerun_config` command-line tool

### Docker Configuration
- Uses host networking mode for device discovery
- Multi-stage build for optimized image size
- Automatic installation of hdhomerun_config binary

### API Endpoints
- `GET /api/devices` - Discover HDHomeRun devices
- `GET /api/devices/:id/info` - Get device information
- `GET /api/devices/:id/tuner/:tuner/status` - Get tuner status
- `GET /api/devices/:id/tuner/:tuner/programs` - Get programs on current channel
- `GET /api/devices/:id/tuner/:tuner/plpinfo` - Get ATSC 3.0 PLP information
- `GET /api/devices/:id/tuner/:tuner/l1info` - Get ATSC 3.0 L1 information
- `POST /api/devices/:id/tuner/:tuner/channel` - Set channel
- `POST /api/devices/:id/tuner/:tuner/clear` - Clear/stop tuner
- `GET /api/devices/:id/stream/play.m3u?ch=&program=&name=` - Download M3U playlist for a program
- `GET /api/devices/:id/stream/url?ch=&program=` - Get raw stream URL for a program
- WebSocket: `start-monitoring` - Begin real-time signal updates
- WebSocket: `stop-monitoring` - Stop real-time signal updates

## Development

To run in development mode:

1. **Backend** (in `/backend` directory):
   ```bash
   npm install
   npm run dev
   ```

2. **Frontend** (in `/frontend` directory):
   ```bash
   npm install
   npm start
   ```

## Troubleshooting

### No devices found
- Ensure HDHomeRun devices are on the same network
- Check that host networking mode is enabled in Docker
- Verify `hdhomerun_config discover` works from command line

### Poor signal quality
- Use Signal Strength for rough antenna direction
- Optimize antenna position based on SNR Quality
- Symbol Quality should reach 100% when properly aligned

### Connection issues
- Check firewall settings
- Ensure port 3000 is accessible
- Verify Docker container is running with host networking

## Buy Me A Coffee
<img width="433" height="439" alt="image" src="https://github.com/user-attachments/assets/e8555d66-fb4b-4f8e-88a8-35fc613ea400" />

## License

This project is provided as-is for personal use. HDHomeRun is a trademark of SiliconDust Engineering Ltd.
