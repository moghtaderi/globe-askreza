/**
 * @fileoverview AskReza.Radio - Global Radio Visualization Platform
 *
 * A Radio Garden-inspired web application that displays radio stations from around
 * the world on an interactive 3D globe. Users can explore stations by navigating
 * the globe and tune into live radio streams.
 *
 * @description
 * Key Features:
 * - CesiumJS 3D globe with MapTiler satellite imagery
 * - Real-time radio station data from Radio Browser API
 * - Audio-reactive visual effects (radio wave rings)
 * - Spatial indexing via K-d tree for O(log n) nearest station lookup
 * - Responsive design with mobile touch support
 * - Media Session API integration for system media controls
 *
 * Architecture:
 * - Globe Module: Cesium initialization and camera controls
 * - Station Module: Data fetching, filtering, and marker rendering
 * - Audio Module: Playback, Web Audio API analysis, and visualization
 * - Interaction Module: Mouse/touch handling and station selection
 *
 * @author AskReza.Radio
 * @version 1.0.0
 * @license MIT
 */

'use strict';

/* =============================================================================
   TYPE DEFINITIONS
   ============================================================================= */

/**
 * @typedef {Object} Station
 * @property {string} id - Unique station identifier (UUID)
 * @property {string} name - Station display name
 * @property {string|null} url - Audio stream URL (null for demo stations)
 * @property {string} country - Full country name
 * @property {string} countryCode - ISO 3166-1 alpha-2 country code
 * @property {string} [state] - State/region name (optional)
 * @property {string} codec - Audio codec (e.g., 'MP3', 'AAC')
 * @property {number} [bitrate] - Stream bitrate in kbps
 * @property {number} lat - Latitude in degrees (-90 to 90)
 * @property {number} lon - Longitude in degrees (-180 to 180)
 * @property {number} clicks - Popularity metric (click count)
 * @property {string} [favicon] - Station logo URL
 * @property {string} [tags] - Comma-separated genre/category tags
 */

/**
 * @typedef {Object} KDTreeNode
 * @property {number[]} position - [latitude, longitude] coordinates
 * @property {number} index - Index in the stations array
 * @property {Station} station - Reference to the station object
 */

/**
 * @typedef {Object} WaveRingConfig
 * @property {number} radius - Ring radius multiplier (1.0 = globe surface)
 * @property {string} color - CSS color string for the ring
 * @property {number} baseOpacity - Maximum opacity (0.0 - 1.0)
 * @property {number} radiusMultiplier - Computed radius multiplier
 * @property {number} index - Ring index (0 = innermost)
 * @property {number} phaseDelay - Animation phase offset in radians
 * @property {number} currentOpacity - Current animated opacity
 * @property {number} baseRadius - Original radius value
 */

/**
 * @typedef {Object} GlobeScreenInfo
 * @property {number} centerX - Globe center X coordinate in screen pixels
 * @property {number} centerY - Globe center Y coordinate in screen pixels
 * @property {number} radius - Globe apparent radius in screen pixels
 */

/* =============================================================================
   CONFIGURATION CONSTANTS
   ============================================================================= */

/**
 * MapTiler API key for satellite imagery tiles.
 * @see https://www.maptiler.com/
 * @constant {string}
 */
const MAPTILER_API_KEY = 'Jh4NDQuyldDGPl3wQqXE';

/**
 * Maximum number of station markers to render on the globe.
 * Higher values increase visual density but may impact performance.
 * @constant {number}
 */
const MARKER_COUNT = 50000;

/**
 * Camera height limits in meters.
 * These control the zoom range of the globe view.
 * @constant {Object}
 */
const CAMERA_LIMITS = {
    /** Minimum camera height (~1km) - closest zoom level */
    MIN_HEIGHT: 1000,
    /** Maximum camera height (~25,000km) - farthest zoom level */
    MAX_HEIGHT: 25000000,
    /** Initial camera height (~15,000km) - default view */
    INITIAL_HEIGHT: 15000000
};

/**
 * Radio Browser API endpoints with geographic redundancy.
 * The application tries each server in order until one succeeds.
 * @see https://www.radio-browser.info/
 * @constant {string[]}
 */
const RADIO_API_SERVERS = [
    'https://all.api.radio-browser.info',
    'https://fi1.api.radio-browser.info',
    'https://de1.api.radio-browser.info'
];

/**
 * Available station filter categories.
 * @constant {string[]}
 */
const STATION_TYPES = [
    'all', 'music', 'news', 'talk', 'sports',
    'culture', 'pop', 'rock', 'jazz', 'classical'
];

/**
 * Initial camera position (Arabian Peninsula region).
 * @constant {Object}
 */
const INITIAL_POSITION = {
    LAT: 18,
    LON: 51
};

/**
 * Audio-reactive wave ring configuration.
 * @constant {Object}
 */
const WAVE_CONFIG = {
    /** Number of concentric rings around the globe */
    NUM_RINGS: 5,
    /** Number of vertices per ring (higher = smoother) */
    SEGMENTS: 365,
    /** Base distance multiplier from Earth's surface */
    BASE_MULTIPLIER: 1.05
};

/**
 * Background starfield configuration.
 * @constant {Object}
 */
const STAR_CONFIG = {
    /** Total number of background stars */
    STAR_COUNT: 500,
    /** Percentage of stars that pulse (0-1) */
    PULSING_RATIO: 0.25,
    /** Minimum star size in pixels */
    MIN_SIZE: 0.3,
    /** Maximum star size in pixels */
    MAX_SIZE: 1.2,
    /** Minimum star base opacity */
    MIN_OPACITY: 0.4,
    /** Maximum star base opacity */
    MAX_OPACITY: 1.0,
    /** Pulsing speed range (radians per frame) */
    PULSE_SPEED_MIN: 0.015,
    PULSE_SPEED_MAX: 0.035,
    /** Pulsing intensity (how much opacity varies) */
    PULSE_INTENSITY: 2,
    /** Parallax movement multiplier */
    PARALLAX_STRENGTH: 200,
    /** Maximum shooting stars visible at once */
    MAX_SHOOTING_STARS: 2,
    /** Chance per frame to spawn a shooting star (0-1) */
    SHOOTING_STAR_CHANCE: 0.002,
    /** Shooting star min/max speed */
    SHOOTING_SPEED_MIN: 4,
    SHOOTING_SPEED_MAX: 8,
    /** Shooting star trail length multiplier */
    TRAIL_LENGTH: 25,
    /** Shooting star min/max lifespan in frames */
    SHOOTING_LIFESPAN_MIN: 40,
    SHOOTING_LIFESPAN_MAX: 80
};

/**
 * Fun radio facts displayed during loading.
 * Educational tidbits to entertain users while waiting.
 * @constant {string[]}
 */
const RADIO_FACTS = [
    "The first radio broadcast was in 1906 by Reginald Fessenden",
    "Radio waves travel at the speed of light: 299,792 km/s",
    "There are over 44,000 radio stations worldwide",
    "The most powerful radio station ever was WLW at 500,000 watts",
    "FM radio was invented by Edwin Armstrong in 1933",
    "Radio signals from Earth have traveled 100+ light years into space",
    "The longest running radio show is Grand Ole Opry since 1925",
    "Marconi sent the first transatlantic radio signal in 1901",
    "Car radios became popular in the 1930s",
    "The word 'radio' comes from 'radius', meaning ray in Latin",
    "Jupiter emits radio waves that can be detected on Earth",
    "The BBC World Service broadcasts in 40+ languages",
    "Pirate radio stations broadcast from ships in the 1960s",
    "AM radio waves can bounce off the ionosphere at night",
    "The first SOS signal was sent via radio in 1909"
];

/* =============================================================================
   APPLICATION STATE
   ============================================================================= */

/**
 * Global application state container.
 * Organized by functional domain for clarity.
 */

// --- Cesium Globe State ---
/** @type {Cesium.Viewer|null} */
let viewer = null;

/** @type {Cesium.CustomDataSource|null} */
let stationDataSource = null;

/** @type {Cesium.Entity[]} */
let stationEntities = [];

/** @type {Cesium.Entity|null} */
let highlightEntity = null;

/** @type {Cesium.ScreenSpaceEventHandler|null} */
let screenSpaceHandler = null;

/** @type {Cesium.Cartesian3|null} */
let lastCameraPosition = null;

// --- Station Data State ---
/** @type {Station[]} */
let stations = [];

/** @type {Station[]} */
let filteredStations = [];

/** @type {string} */
let currentFilter = 'all';

/** @type {KDTree|null} */
let kdTree = null;

/** @type {Station|null} */
let currentStation = null;

/** @type {boolean} */
let isStationLocked = false;

// --- Audio State ---
/** @type {AudioContext|null} */
let audioContext = null;

/** @type {AnalyserNode|null} */
let audioAnalyser = null;

/** @type {MediaElementAudioSourceNode|null} */
let audioSource = null;

/** @type {Uint8Array|null} */
let frequencyData = null;

/** @type {boolean} */
let isPlaying = false;

/** @type {number} */
let lastPulse = 0;

// --- Wave Animation State ---
/** @type {HTMLCanvasElement|null} */
let waveCanvas = null;

/** @type {CanvasRenderingContext2D|null} */
let waveCtx = null;

/** @type {WaveRingConfig[]} */
let waveRings = [];

// --- Star Animation State ---
/** @type {HTMLCanvasElement|null} */
let starCanvas = null;

/** @type {CanvasRenderingContext2D|null} */
let starCtx = null;

/** @type {Array<{x: number, y: number, baseX: number, baseY: number, size: number, baseOpacity: number, pulses: boolean, pulsePhase: number, pulseSpeed: number, depth: number}>} */
let stars = [];

/** @type {Array<{x: number, y: number, vx: number, vy: number, life: number, maxLife: number, size: number}>} */
let shootingStars = [];

/** @type {number} Last camera heading for parallax calculation */
let lastCameraHeading = 0;

/** @type {number} Last camera pitch for parallax calculation */
let lastCameraPitch = 0;

// --- UI State ---
/** @type {number|null} */
let filterHideTimeout = null;

/** @type {boolean} */
let isDragging = false;

/** @type {boolean} */
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
);

// --- Loading Animation State ---
/** @type {number|null} */
let loadingAnimationFrame = null;

/** @type {number} */
let currentLoadingProgress = 0;

/** @type {number} */
let targetLoadingProgress = 0;

/** @type {number|null} */
let factRotationInterval = null;

/** @type {number} */
let currentFactIndex = 0;

/* =============================================================================
   DOM ELEMENT REFERENCES
   ============================================================================= */

/**
 * Cached DOM element references for performance.
 * Elements are queried once at module load time.
 */
const DOM = {
    loadingScreen: document.getElementById('loadingScreen'),
    loadingStatus: document.getElementById('loadingStatus'),
    loadingProgress: document.getElementById('loadingProgress'),
    radioFact: document.getElementById('radioFact'),
    stationCount: document.getElementById('stationCount'),
    stationPanel: document.getElementById('stationPanel'),
    stationName: document.getElementById('stationName'),
    stationLocation: document.getElementById('stationLocation'),
    stationCountry: document.getElementById('stationCountry'),
    stationCodec: document.getElementById('stationCodec'),
    nowPlaying: document.getElementById('nowPlaying'),
    playBtn: document.getElementById('playBtn'),
    volumeSlider: document.getElementById('volumeSlider'),
    audioPlayer: document.getElementById('audioPlayer'),
    tuningRing: document.querySelector('.tuning-ring'),
    instructions: document.getElementById('instructions'),
    coordinates: document.getElementById('coordinates'),
    lockBtn: document.getElementById('lockBtn')
};

/* =============================================================================
   K-D TREE IMPLEMENTATION
   ============================================================================= */

/**
 * A 2-dimensional K-d tree for efficient spatial nearest-neighbor queries.
 *
 * K-d trees partition space recursively, enabling O(log n) average-case
 * nearest neighbor lookups compared to O(n) for brute-force search.
 * This is critical for real-time station detection as the user navigates.
 *
 * @class
 * @see https://en.wikipedia.org/wiki/K-d_tree
 *
 * @example
 * const points = stations.map(s => ({
 *     position: [s.lat, s.lon],
 *     station: s
 * }));
 * const tree = new KDTree(points);
 * const nearest = tree.nearest([40.7, -74.0]);
 */
class KDTree {
    /**
     * Constructs a K-d tree from an array of points.
     *
     * @param {KDTreeNode[]} points - Array of points with position and data
     * @param {number} [depth=0] - Current tree depth (used for axis selection)
     */
    constructor(points, depth = 0) {
        if (points.length === 0) {
            this.point = null;
            this.left = null;
            this.right = null;
            return;
        }

        // Alternate between lat (0) and lon (1) axes at each level
        const axis = depth % 2;

        // Sort points by the current axis and find median
        points.sort((a, b) => a.position[axis] - b.position[axis]);
        const median = Math.floor(points.length / 2);

        // Store median point and recursively build subtrees
        this.point = points[median];
        this.axis = axis;
        this.left = new KDTree(points.slice(0, median), depth + 1);
        this.right = new KDTree(points.slice(median + 1), depth + 1);
    }

    /**
     * Finds the nearest point to a target location.
     *
     * Uses recursive descent with pruning: if the distance to the splitting
     * plane is greater than the current best distance, the other subtree
     * can be safely ignored.
     *
     * @param {number[]} target - Target coordinates [lat, lon]
     * @param {KDTreeNode|null} [best=null] - Current best match
     * @param {number} [bestDist=Infinity] - Distance to current best match
     * @returns {{point: KDTreeNode|null, dist: number}} Nearest point and distance
     */
    nearest(target, best = null, bestDist = Infinity) {
        if (this.point === null) {
            return { point: best, dist: bestDist };
        }

        // Check if current node is closer than best
        const dist = this._distance(target, this.point.position);
        if (dist < bestDist) {
            best = this.point;
            bestDist = dist;
        }

        // Determine which subtree to search first based on target position
        const axis = this.axis;
        const diff = target[axis] - this.point.position[axis];
        const [first, second] = diff < 0
            ? [this.left, this.right]
            : [this.right, this.left];

        // Search the closer subtree first
        const result = first.nearest(target, best, bestDist);
        best = result.point;
        bestDist = result.dist;

        // Only search the other subtree if it could contain a closer point
        // (i.e., the splitting plane is closer than the current best distance)
        if (Math.abs(diff) < bestDist) {
            const result2 = second.nearest(target, best, bestDist);
            best = result2.point;
            bestDist = result2.dist;
        }

        return { point: best, dist: bestDist };
    }

    /**
     * Computes Euclidean distance between two coordinate pairs.
     * Uses simple Euclidean distance which is sufficient for nearby points.
     *
     * @private
     * @param {number[]} a - First coordinate [lat, lon]
     * @param {number[]} b - Second coordinate [lat, lon]
     * @returns {number} Euclidean distance
     */
    _distance(a, b) {
        const dLat = a[0] - b[0];
        const dLon = a[1] - b[1];
        return Math.sqrt(dLat * dLat + dLon * dLon);
    }
}

/* =============================================================================
   CESIUM GLOBE INITIALIZATION
   ============================================================================= */

/**
 * Initializes the CesiumJS 3D globe with MapTiler satellite imagery.
 *
 * This function:
 * 1. Creates a Cesium Viewer with customized UI settings
 * 2. Configures MapTiler as the imagery provider
 * 3. Sets up atmosphere and lighting effects
 * 4. Generates a procedural starfield skybox
 * 5. Positions the camera at the initial view
 *
 * @returns {boolean} True if initialization succeeded, false otherwise
 */
function initGlobe() {
    updateLoadingStatus('Initializing 3D globe...', 10);

    // Disable Cesium Ion (using MapTiler instead)
    Cesium.Ion.defaultAccessToken = undefined;

    // Create Cesium viewer with minimal UI and transparent background
    viewer = new Cesium.Viewer('globe-container', {
        imageryProvider: false,  // Added manually below
        baseLayerPicker: false,
        geocoder: false,
        homeButton: false,
        sceneModePicker: false,
        navigationHelpButton: false,
        animation: false,
        timeline: false,
        fullscreenButton: false,
        vrButton: false,
        infoBox: false,
        selectionIndicator: false,
        shadows: false,
        shouldAnimate: true,
        requestRenderMode: false,
        maximumRenderTimeChange: Infinity,
        // Enable WebGL alpha for transparent background
        contextOptions: {
            webgl: {
                alpha: true,
                premultipliedAlpha: true
            }
        }
    });

    // Configure MapTiler satellite imagery
    const mapTilerImagery = new Cesium.UrlTemplateImageryProvider({
        url: `https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${MAPTILER_API_KEY}`,
        minimumLevel: 0,
        maximumLevel: 20,
        credit: '© MapTiler © OpenStreetMap'
    });

    // Add imagery layer with error handling
    viewer.imageryLayers.addImageryProvider(mapTilerImagery);
    mapTilerImagery.errorEvent.addEventListener((err) => {
        console.warn('MapTiler tile error:', err);
    });

    // Configure globe appearance with day/night lighting
    const globe = viewer.scene.globe;
    globe.enableLighting = true;  // Enable day/night based on real sun position
    globe.baseColor = Cesium.Color.fromCssColorString('#1a4a2e');  // Fallback while loading

    // Night fade distances - smaller = more obvious day/night contrast
    globe.nightFadeOutDistance = 1e7;
    globe.nightFadeInDistance = 3e6;

    // Disable sky atmosphere to allow transparent background (stars visible)
    viewer.scene.skyAtmosphere.show = false;

    // Configure sun - hidden visually but provides lighting direction
    viewer.scene.sun.show = false;
    viewer.scene.moon.show = false;

    // Use sun light with high intensity for bright globe
    viewer.scene.light = new Cesium.SunLight({
        intensity: 7.0  // Much brighter for vivid day/night
    });

    // Set transparent background so stars show through
    viewer.scene.backgroundColor = Cesium.Color.TRANSPARENT;
    viewer.scene.skyBox = undefined;

    // Ensure globe doesn't render ground atmosphere over transparent areas
    globe.showGroundAtmosphere = false;

    // Set current time for accurate day/night positioning
    viewer.clock.currentTime = Cesium.JulianDate.now();
    viewer.clock.shouldAnimate = true;

    // Set initial camera position
    viewer.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(
            INITIAL_POSITION.LON,
            INITIAL_POSITION.LAT,
            CAMERA_LIMITS.INITIAL_HEIGHT
        ),
        orientation: {
            heading: 0,
            pitch: Cesium.Math.toRadians(-90),  // Looking straight down
            roll: 0
        }
    });

    // Create data source for station markers
    stationDataSource = new Cesium.CustomDataSource('stations');
    viewer.dataSources.add(stationDataSource);

    // Hide Cesium credits for cleaner UI
    viewer.cesiumWidget.creditContainer.style.display = 'none';

    console.log('Cesium globe initialized with MapTiler imagery');
    updateLoadingStatus('Globe ready...', 20);

    return true;
}

/* =============================================================================
   RADIO WAVE VISUALIZATION
   ============================================================================= */

/**
 * Creates the canvas overlay for audio-reactive radio wave rings.
 *
 * The wave canvas sits above the globe and renders concentric rings
 * that pulse and distort based on the audio frequency spectrum.
 */
function createWaveCanvas() {
    // Create overlay canvas
    waveCanvas = document.createElement('canvas');
    waveCanvas.id = 'wave-canvas';
    waveCanvas.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 2;
    `;
    document.body.appendChild(waveCanvas);

    waveCtx = waveCanvas.getContext('2d');
    resizeWaveCanvas();
    window.addEventListener('resize', resizeWaveCanvas);

    // Initialize ring configurations
    // Each ring has increasing radius and decreasing opacity
    const ringConfigs = [
        { radius: 1.0,   color: '#00d4ff', baseOpacity: 0.95 },
        { radius: 1.025, color: '#4ade80', baseOpacity: 0.76 },
        { radius: 1.05,  color: '#00ffaa', baseOpacity: 0.65 },
        { radius: 1.075, color: '#22d3ee', baseOpacity: 0.40 },
        { radius: 1.1,   color: '#10b981', baseOpacity: 0.20 }
    ];

    waveRings = ringConfigs.map((config, index) => ({
        ...config,
        radiusMultiplier: WAVE_CONFIG.BASE_MULTIPLIER * config.radius,
        index,
        phaseDelay: index * 0.25,  // Stagger for wave propagation effect
        currentOpacity: 0,
        baseRadius: config.radius
    }));

    // Start the animation loop
    animateWaves();
}

/**
 * Resizes the wave canvas to match window dimensions.
 * Called on window resize to maintain proper scaling.
 */
function resizeWaveCanvas() {
    if (waveCanvas) {
        waveCanvas.width = window.innerWidth;
        waveCanvas.height = window.innerHeight;
    }
}

/**
 * Main animation loop for the radio wave rings.
 *
 * This function runs every frame and:
 * 1. Samples audio frequency data from the analyser
 * 2. Calculates wave distortion based on frequencies
 * 3. Renders each ring with smooth Catmull-Rom interpolation
 *
 * The rings react to bass frequencies with pulsing opacity and
 * mid-range frequencies with wave distortion around the perimeter.
 */
function animateWaves() {
    requestAnimationFrame(animateWaves);

    if (!waveCtx || !waveCanvas) return;

    // Clear previous frame
    waveCtx.clearRect(0, 0, waveCanvas.width, waveCanvas.height);

    // Get current audio pulse level
    const pulse = getAudioPulse();

    // Calculate globe position and size on screen
    const globeInfo = getGlobeScreenInfo();
    if (!globeInfo) return;

    const { centerX, centerY, radius } = globeInfo;
    const scaleFactor = radius / 100;

    // Sample audio frequency data for wave distortion
    let frequencies = new Array(WAVE_CONFIG.SEGMENTS).fill(0);
    let avgVolume = 0;
    let peakVolume = 0;
    let bassLevel = 0;

    if (audioAnalyser && frequencyData && isPlaying) {
        audioAnalyser.getByteFrequencyData(frequencyData);

        // Calculate volume statistics
        for (let i = 0; i < frequencyData.length; i++) {
            avgVolume += frequencyData[i];
            if (frequencyData[i] > peakVolume) peakVolume = frequencyData[i];
        }
        avgVolume = avgVolume / frequencyData.length / 255;
        peakVolume /= 255;

        // Extract bass level (first 10 frequency bins)
        for (let i = 0; i < 10; i++) {
            bassLevel += frequencyData[i];
        }
        bassLevel = bassLevel / 10 / 255;

        // Map frequencies around the ring perimeter
        for (let i = 0; i < WAVE_CONFIG.SEGMENTS; i++) {
            const freqIndex = Math.floor((i / WAVE_CONFIG.SEGMENTS) * frequencyData.length * 0.6);
            frequencies[i] = Math.sqrt(frequencyData[freqIndex] / 255);
        }
    }

    // Animation timing
    const time = Date.now() * 0.0035;
    const volumeBoost = Math.max(pulse * 2.6, peakVolume * 0.6, avgVolume * 0.3);
    const silenceThreshold = 0.2;

    // Render each ring
    waveRings.forEach((ring, ringIndex) => {
        if (!ring) return;

        // Handle opacity fading
        if (pulse < silenceThreshold && avgVolume < silenceThreshold) {
            // Fade out during silence
            ring.currentOpacity = Math.max(0, ring.currentOpacity - 0.06);
            if (ring.currentOpacity <= 0) return;
        } else {
            // Animate opacity based on audio
            const bassBump = bassLevel * 0.4 * (1 + ringIndex * 0.2);
            const targetOpacity = Math.min(
                ring.baseOpacity,
                ring.baseOpacity * volumeBoost * 1.2 + bassBump
            );
            ring.currentOpacity += (targetOpacity - ring.currentOpacity) * 0.25;
        }

        const baseRadius = radius * ring.radiusMultiplier;

        // Calculate maximum wave amplitude (prevents visual clipping)
        const maxWaveAmplitude = (45.0 + ringIndex * 0.75) * scaleFactor;

        // Generate control points for smooth wave shape
        const controlPointCount = 32;
        const controlRadii = [];

        for (let i = 0; i < controlPointCount; i++) {
            const angle = (i / controlPointCount) * Math.PI * 2;
            const freqIndex = Math.floor((i / controlPointCount) * WAVE_CONFIG.SEGMENTS) % WAVE_CONFIG.SEGMENTS;
            const freq = frequencies[freqIndex] || 0;

            // Combine multiple wave frequencies for organic motion
            const ringTime = time + ring.phaseDelay;
            const wave1 = Math.sin(angle * 5 + ringTime) * 0.06;
            const wave2 = Math.sin(angle * 8 - ringTime * 0.7) * 0.03;
            const wave3 = Math.sin(angle * 3 + ringTime * 0.5) * 0.005;

            // Audio-driven frequency spike
            const freqSpike = freq * freq * 0.3;

            // Combine all wave effects
            const waveAmount = ((wave1 + wave2 + wave3) + freqSpike) * volumeBoost * 0.45;

            // Scale and clamp to prevent overflow
            const scaledWave = waveAmount * radius;
            const clampedWave = Math.max(-maxWaveAmplitude, Math.min(maxWaveAmplitude, scaledWave));

            controlRadii.push(clampedWave);
        }

        // Interpolate control points using Catmull-Rom splines for smoothness
        const smoothRadii = interpolateCatmullRom(controlRadii, WAVE_CONFIG.SEGMENTS);

        // Draw the ring path
        waveCtx.beginPath();
        waveCtx.strokeStyle = ring.color;
        waveCtx.lineWidth = 2 + ringIndex * 0.5;
        waveCtx.globalAlpha = ring.currentOpacity;

        for (let i = 0; i <= WAVE_CONFIG.SEGMENTS; i++) {
            const angle = (i / WAVE_CONFIG.SEGMENTS) * Math.PI * 2;
            const smoothRadius = baseRadius + smoothRadii[i];

            const x = centerX + Math.cos(angle) * smoothRadius;
            const y = centerY + Math.sin(angle) * smoothRadius;

            if (i === 0) {
                waveCtx.moveTo(x, y);
            } else {
                waveCtx.lineTo(x, y);
            }
        }

        waveCtx.closePath();
        waveCtx.stroke();
    });

    waveCtx.globalAlpha = 1;
}

/**
 * Interpolates control points using Catmull-Rom splines.
 *
 * Catmull-Rom splines pass through all control points and provide
 * smooth curves without the sharp corners of linear interpolation.
 *
 * @param {number[]} controlRadii - Array of control point radii
 * @param {number} segments - Number of output segments
 * @returns {number[]} Interpolated radius values
 */
function interpolateCatmullRom(controlRadii, segments) {
    const controlPointCount = controlRadii.length;
    const smoothRadii = [];

    for (let i = 0; i <= segments; i++) {
        const t = (i / segments) * controlPointCount;
        const idx = Math.floor(t) % controlPointCount;
        const frac = t - Math.floor(t);

        // Get four control points for Catmull-Rom interpolation
        const p0 = controlRadii[(idx - 1 + controlPointCount) % controlPointCount];
        const p1 = controlRadii[idx];
        const p2 = controlRadii[(idx + 1) % controlPointCount];
        const p3 = controlRadii[(idx + 2) % controlPointCount];

        // Catmull-Rom spline formula
        const t2 = frac * frac;
        const t3 = t2 * frac;
        const smoothWave = 0.5 * (
            (2 * p1) +
            (-p0 + p2) * frac +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3
        );

        smoothRadii.push(smoothWave);
    }

    return smoothRadii;
}

/**
 * Calculates the globe's position and apparent size on screen.
 *
 * Uses the camera's field of view and distance from Earth to determine
 * the angular size of the globe as projected onto the screen.
 *
 * @returns {GlobeScreenInfo|null} Globe screen info, or null if unavailable
 */
function getGlobeScreenInfo() {
    if (!viewer) return null;

    const globe = viewer.scene.globe;
    const ellipsoid = globe.ellipsoid;
    const camera = viewer.camera;

    // Get camera distance from Earth's center
    const cameraPosition = camera.positionWC;
    const cameraDistance = Cesium.Cartesian3.magnitude(cameraPosition);

    // Calculate angular size of Earth as seen from camera
    const earthRadius = ellipsoid.maximumRadius;
    const angularRadius = Math.asin(earthRadius / cameraDistance);

    // Convert angular size to screen pixels
    const fov = camera.frustum.fovy;
    const screenHeight = waveCanvas.height;
    const screenRadius = (angularRadius / (fov / 2)) * (screenHeight / 2);

    return {
        centerX: waveCanvas.width / 2,
        centerY: waveCanvas.height / 2,
        radius: screenRadius * 0.95  // Slightly smaller to hug the globe
    };
}

/* =============================================================================
   BACKGROUND STARFIELD
   ============================================================================= */

/**
 * Creates the canvas overlay for the animated starfield background.
 *
 * The star canvas sits behind the globe and renders:
 * - Static stars with varying sizes and brightness
 * - Pulsing stars that fade in and out smoothly
 * - Shooting stars that streak across the sky
 */
function createStarCanvas() {
    // Create background canvas (behind globe)
    starCanvas = document.createElement('canvas');
    starCanvas.id = 'star-canvas';
    starCanvas.style.cssText = `
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
        z-index: 0;
    `;
    document.body.insertBefore(starCanvas, document.body.firstChild);

    starCtx = starCanvas.getContext('2d');
    resizeStarCanvas();
    window.addEventListener('resize', resizeStarCanvas);

    // Initialize stars
    initializeStars();

    // Start the animation loop
    animateStars();
}

/**
 * Resizes the star canvas to match window dimensions.
 * Reinitializes stars to fill the new canvas size.
 */
function resizeStarCanvas() {
    if (starCanvas) {
        starCanvas.width = window.innerWidth;
        starCanvas.height = window.innerHeight;
        // Reinitialize stars for new dimensions
        if (stars.length > 0) {
            initializeStars();
        }
    }
}

/**
 * Initializes the star array with random positions and properties.
 * Some stars are configured to pulse for added visual interest.
 * Each star has a depth value for parallax effect when camera moves.
 */
function initializeStars() {
    stars = [];
    const width = starCanvas.width;
    const height = starCanvas.height;

    for (let i = 0; i < STAR_CONFIG.STAR_COUNT; i++) {
        const pulses = Math.random() < STAR_CONFIG.PULSING_RATIO;
        const baseX = Math.random() * width;
        const baseY = Math.random() * height;
        // Depth affects parallax intensity (0.6 to 1.0 - all stars move visibly)
        const depth = 0.6 + Math.random() * 0.4;
        stars.push({
            x: baseX,
            y: baseY,
            baseX: baseX,
            baseY: baseY,
            size: STAR_CONFIG.MIN_SIZE + Math.random() * (STAR_CONFIG.MAX_SIZE - STAR_CONFIG.MIN_SIZE),
            baseOpacity: STAR_CONFIG.MIN_OPACITY + Math.random() * (STAR_CONFIG.MAX_OPACITY - STAR_CONFIG.MIN_OPACITY),
            pulses: pulses,
            pulsePhase: Math.random() * Math.PI * 2,
            pulseSpeed: STAR_CONFIG.PULSE_SPEED_MIN + Math.random() * (STAR_CONFIG.PULSE_SPEED_MAX - STAR_CONFIG.PULSE_SPEED_MIN),
            depth: depth
        });
    }

    // Initialize camera tracking
    if (viewer && viewer.camera) {
        lastCameraHeading = viewer.camera.heading;
        lastCameraPitch = viewer.camera.pitch;
    }
}

/**
 * Spawns a new shooting star at a random position.
 * Shooting stars can streak in any direction across the sky.
 */
function spawnShootingStar() {
    if (shootingStars.length >= STAR_CONFIG.MAX_SHOOTING_STARS) return;

    const width = starCanvas.width;
    const height = starCanvas.height;

    // Choose a random edge to spawn from (0=top, 1=right, 2=bottom, 3=left)
    const edge = Math.floor(Math.random() * 4);
    let x, y, angle;

    switch (edge) {
        case 0: // Top edge - move downward
            x = Math.random() * width;
            y = -10;
            angle = Math.PI / 2 + (Math.random() - 0.5) * 0.8; // 50-130 degrees
            break;
        case 1: // Right edge - move leftward
            x = width + 10;
            y = Math.random() * height * 0.7;
            angle = Math.PI + (Math.random() - 0.5) * 0.8; // 140-220 degrees
            break;
        case 2: // Bottom edge - move upward (rare, for variety)
            x = Math.random() * width;
            y = height + 10;
            angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.8; // -130 to -50 degrees
            break;
        case 3: // Left edge - move rightward
            x = -10;
            y = Math.random() * height * 0.7;
            angle = (Math.random() - 0.5) * 0.8; // -40 to 40 degrees
            break;
    }

    const speed = STAR_CONFIG.SHOOTING_SPEED_MIN +
        Math.random() * (STAR_CONFIG.SHOOTING_SPEED_MAX - STAR_CONFIG.SHOOTING_SPEED_MIN);

    const lifespan = STAR_CONFIG.SHOOTING_LIFESPAN_MIN +
        Math.random() * (STAR_CONFIG.SHOOTING_LIFESPAN_MAX - STAR_CONFIG.SHOOTING_LIFESPAN_MIN);

    shootingStars.push({
        x: x,
        y: y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0,
        maxLife: lifespan,
        size: 0.8 + Math.random() * 0.4,
        trail: []
    });
}

/**
 * Main animation loop for the starfield background.
 * Renders stars with smooth parallax and animated shooting stars.
 */
function animateStars() {
    requestAnimationFrame(animateStars);

    if (!starCtx || !starCanvas) return;

    const width = starCanvas.width;
    const height = starCanvas.height;

    // Track camera for parallax
    if (viewer && viewer.camera) {
        const currentHeading = viewer.camera.heading;
        const currentPitch = viewer.camera.pitch;

        // Calculate delta since last frame
        let deltaHeading = currentHeading - lastCameraHeading;
        let deltaPitch = currentPitch - lastCameraPitch;

        // Handle heading wraparound (0 to 2π)
        if (deltaHeading > Math.PI) deltaHeading -= Math.PI * 2;
        if (deltaHeading < -Math.PI) deltaHeading += Math.PI * 2;

        // Apply parallax to all stars
        const strength = STAR_CONFIG.PARALLAX_STRENGTH;
        stars.forEach(star => {
            // Smooth movement based on depth
            star.baseX -= deltaHeading * strength * star.depth;
            star.baseY -= deltaPitch * strength * star.depth * 0.5;

            // Wrap around screen edges smoothly
            while (star.baseX < 0) star.baseX += width;
            while (star.baseX > width) star.baseX -= width;
            while (star.baseY < 0) star.baseY += height;
            while (star.baseY > height) star.baseY -= height;

            // Smooth interpolation to target position
            star.x += (star.baseX - star.x) * 0.3;
            star.y += (star.baseY - star.y) * 0.3;
        });

        lastCameraHeading = currentHeading;
        lastCameraPitch = currentPitch;
    }

    // Clear with dark background
    starCtx.fillStyle = '#0a0a14';
    starCtx.fillRect(0, 0, width, height);

    // Render stars
    stars.forEach(star => {
        let opacity = star.baseOpacity;

        // Smooth pulsing effect
        if (star.pulses) {
            star.pulsePhase += star.pulseSpeed;
            const pulseFactor = (Math.sin(star.pulsePhase) + 1) / 2;
            opacity = star.baseOpacity * (1 - STAR_CONFIG.PULSE_INTENSITY * pulseFactor);
        }

        // Subtle glow for brighter stars
        if (star.size > 0.8 && opacity > 0.6) {
            const gradient = starCtx.createRadialGradient(
                star.x, star.y, 0,
                star.x, star.y, star.size * 2
            );
            gradient.addColorStop(0, `rgba(255, 255, 255, ${opacity * 0.15})`);
            gradient.addColorStop(1, 'rgba(255, 255, 255, 0)');
            starCtx.fillStyle = gradient;
            starCtx.beginPath();
            starCtx.arc(star.x, star.y, star.size * 2, 0, Math.PI * 2);
            starCtx.fill();
        }

        // Star core
        starCtx.beginPath();
        starCtx.arc(star.x, star.y, star.size, 0, Math.PI * 2);
        starCtx.fillStyle = `rgba(255, 255, 255, ${opacity})`;
        starCtx.fill();
    });

    // Maybe spawn a shooting star
    if (Math.random() < STAR_CONFIG.SHOOTING_STAR_CHANCE) {
        spawnShootingStar();
    }

    // Update and render shooting stars
    shootingStars = shootingStars.filter(shooting => {
        // Update position
        shooting.x += shooting.vx;
        shooting.y += shooting.vy;
        shooting.life++;

        // Store position in trail
        shooting.trail.push({ x: shooting.x, y: shooting.y });
        if (shooting.trail.length > STAR_CONFIG.TRAIL_LENGTH) {
            shooting.trail.shift();
        }

        // Calculate opacity based on lifecycle
        const progress = shooting.life / shooting.maxLife;
        let opacity = 1;
        if (progress < 0.1) {
            opacity = progress / 0.1; // Fade in
        } else if (progress > 0.6) {
            opacity = 1 - (progress - 0.6) / 0.4; // Fade out
        }

        if (opacity <= 0 || shooting.life >= shooting.maxLife) return false;

        // Draw trail as a gradient line
        if (shooting.trail.length > 1) {
            starCtx.beginPath();
            starCtx.moveTo(shooting.trail[0].x, shooting.trail[0].y);

            for (let i = 1; i < shooting.trail.length; i++) {
                starCtx.lineTo(shooting.trail[i].x, shooting.trail[i].y);
            }

            // Create gradient along the trail
            const startPoint = shooting.trail[0];
            const endPoint = shooting.trail[shooting.trail.length - 1];
            const gradient = starCtx.createLinearGradient(
                startPoint.x, startPoint.y,
                endPoint.x, endPoint.y
            );
            gradient.addColorStop(0, 'rgba(255, 255, 255, 0)');
            gradient.addColorStop(0.7, `rgba(220, 240, 255, ${opacity * 0.3})`);
            gradient.addColorStop(1, `rgba(255, 255, 255, ${opacity * 0.8})`);

            starCtx.strokeStyle = gradient;
            starCtx.lineWidth = shooting.size;
            starCtx.lineCap = 'round';
            starCtx.stroke();
        }

        // Bright head of shooting star
        const headGradient = starCtx.createRadialGradient(
            shooting.x, shooting.y, 0,
            shooting.x, shooting.y, shooting.size * 3
        );
        headGradient.addColorStop(0, `rgba(255, 255, 255, ${opacity})`);
        headGradient.addColorStop(0.5, `rgba(200, 230, 255, ${opacity * 0.4})`);
        headGradient.addColorStop(1, 'rgba(150, 200, 255, 0)');

        starCtx.fillStyle = headGradient;
        starCtx.beginPath();
        starCtx.arc(shooting.x, shooting.y, shooting.size * 3, 0, Math.PI * 2);
        starCtx.fill();

        return true;
    });
}

/* =============================================================================
   STATION MARKERS
   ============================================================================= */

/**
 * Creates station marker entities on the globe.
 *
 * Each station is represented as a colored point that scales with distance.
 * A K-d tree is built for efficient nearest-neighbor queries during navigation.
 *
 * @param {Station[]} stationData - Array of station objects to display
 */
function createStationMarkers(stationData) {
    updateLoadingStatus('Mapping transmitters...', 75);

    // Clear existing markers
    stationDataSource.entities.removeAll();
    stationEntities = [];

    const count = Math.min(stationData.length, MARKER_COUNT);

    if (count === 0) {
        console.log('No stations to display');
        kdTree = null;
        return;
    }

    const kdPoints = [];

    // Create point entities for each station
    for (let i = 0; i < count; i++) {
        const station = stationData[i];

        const entity = stationDataSource.entities.add({
            position: Cesium.Cartesian3.fromDegrees(station.lon, station.lat),
            point: {
                pixelSize: 8,
                color: Cesium.Color.fromCssColorString('#4ade80'),
                outlineColor: Cesium.Color.fromCssColorString('#22c55e'),
                outlineWidth: 1,
                disableDepthTestDistance: 0,  // Hide markers behind globe
                scaleByDistance: new Cesium.NearFarScalar(1000, 2, 10000000, 0.5)
            },
            properties: {
                stationIndex: i,
                station: station
            }
        });

        stationEntities.push(entity);

        // Build K-d tree index
        kdPoints.push({
            position: [station.lat, station.lon],
            index: i,
            station: station
        });
    }

    // Build spatial index
    updateLoadingStatus('Optimizing signal detection...', 90);
    kdTree = new KDTree(kdPoints);

    console.log(`Created ${count} station markers`);
    updateLoadingStatus('Ready to broadcast!', 100);
}

/* =============================================================================
   RADIO BROWSER API
   ============================================================================= */

/**
 * Fetches station data from the Radio Browser API.
 *
 * Attempts each API server in order until one succeeds. The response is
 * transformed into the application's station format and deduplicated.
 *
 * @returns {Promise<boolean>} True if stations were loaded successfully
 */
async function fetchStations() {
    updateLoadingStatus('Tuning global frequencies...', 25);

    // Warn about file:// protocol which blocks CORS
    if (window.location.protocol === 'file:') {
        console.error('App opened from file:// - CORS will block API requests.');
        console.log('Tip: Run "python -m http.server 8000" or "npx serve" in the project directory');
    }

    // Try each API server in order
    for (const server of RADIO_API_SERVERS) {
        try {
            updateLoadingStatus('Scanning radio spectrum...', 35);
            console.log(`Attempting to fetch from ${server}...`);

            const response = await fetch(
                `${server}/json/stations?limit=50000&hidebroken=true&has_geo_info=true`
            );

            console.log(`Response from ${server}: status=${response.status}, ok=${response.ok}`);

            if (!response.ok) {
                console.warn(`Server ${server} returned non-OK status: ${response.status}`);
                continue;
            }

            const data = await response.json();
            console.log(`Fetched ${data.length} stations from ${server}`);

            if (data.length === 0) {
                console.warn(`Server ${server} returned empty data`);
                continue;
            }

            updateLoadingStatus('Decoding broadcast signals...', 60);

            // Transform API response to application format
            stations = data
                .filter(s => s.geo_lat && s.geo_long && (s.url_resolved || s.url))
                .map(s => ({
                    id: s.stationuuid,
                    name: s.name,
                    url: s.url_resolved || s.url,
                    country: s.country,
                    countryCode: s.countrycode,
                    state: s.state,
                    codec: s.codec?.toUpperCase() || 'UNKNOWN',
                    bitrate: s.bitrate,
                    lat: parseFloat(s.geo_lat),
                    lon: parseFloat(s.geo_long),
                    clicks: s.clickcount || 0,
                    favicon: s.favicon,
                    tags: s.tags?.toLowerCase() || ''
                }));

            // Remove duplicates by UUID
            const uniqueStations = new Map();
            stations.forEach(s => uniqueStations.set(s.id, s));
            stations = Array.from(uniqueStations.values());

            console.log(`After filtering and dedup: ${stations.length} stations`);

            filteredStations = [...stations];
            DOM.stationCount.textContent = `${stations.length.toLocaleString()} stations`;

            updateLoadingStatus('Plotting signal sources...', 70);
            createStationMarkers(filteredStations);

            return true;

        } catch (error) {
            console.error(`Failed to fetch from ${server}:`, error.message || error);
            console.error('Error details:', error);
        }
    }

    // All servers failed - use demo mode
    console.error('All API servers failed - falling back to demo stations');

    if (window.location.protocol === 'file:') {
        console.error('SOLUTION: Serve the app via HTTP. Run: python3 -m http.server 8000');
        alert(
            'Demo Mode: API blocked by browser.\n\n' +
            'To load real stations, serve this app via HTTP:\n' +
            '1. Open terminal in project folder\n' +
            '2. Run: python3 -m http.server 8000\n' +
            '3. Open: http://localhost:8000'
        );
    }

    updateLoadingStatus('Loading fallback frequencies...', 55);
    createDemoStations();
    return false;
}

/**
 * Creates demo station data when the API is unavailable.
 *
 * Generates 2000 fake stations distributed around 5 major world cities.
 * Demo stations have null URLs and cannot be played.
 */
function createDemoStations() {
    const cities = [
        { name: 'New York Radio', lat: 40.7128, lon: -74.0060, country: 'USA' },
        { name: 'London FM', lat: 51.5074, lon: -0.1278, country: 'UK' },
        { name: 'Tokyo Radio', lat: 35.6762, lon: 139.6503, country: 'Japan' },
        { name: 'Paris Radio', lat: 48.8566, lon: 2.3522, country: 'France' },
        { name: 'Sydney FM', lat: -33.8688, lon: 151.2093, country: 'Australia' }
    ];

    stations = [];

    for (let i = 0; i < 2000; i++) {
        const baseCity = cities[i % cities.length];
        stations.push({
            id: `demo-${i}`,
            name: `${baseCity.name} ${Math.floor(i / 10) + 1}`,
            url: null,  // Demo stations cannot be played
            country: baseCity.country,
            countryCode: baseCity.country.slice(0, 2).toUpperCase(),
            codec: 'MP3',
            bitrate: 128,
            lat: baseCity.lat + (Math.random() - 0.5) * 20,
            lon: baseCity.lon + (Math.random() - 0.5) * 20,
            clicks: Math.floor(Math.random() * 10000)
        });
    }

    filteredStations = [...stations];
    DOM.stationCount.textContent = `${stations.length.toLocaleString()} demo stations`;
    createStationMarkers(stations);
}

/* =============================================================================
   USER INTERACTION HANDLERS
   ============================================================================= */

/**
 * Initializes all user interaction handlers.
 *
 * Sets up:
 * - Mouse/touch event handlers for globe navigation
 * - Click handlers for station selection
 * - Audio control event listeners
 * - Camera zoom limits
 */
function initInteractions() {
    // Screen space event handler for Cesium interactions
    screenSpaceHandler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);

    // Continuous rendering callback for station detection
    viewer.scene.postRender.addEventListener(onSceneRender);

    // Click to select station
    screenSpaceHandler.setInputAction(onClick, Cesium.ScreenSpaceEventType.LEFT_CLICK);

    // Track dragging for snap-to-station feature
    screenSpaceHandler.setInputAction(onDragStart, Cesium.ScreenSpaceEventType.LEFT_DOWN);
    screenSpaceHandler.setInputAction(onDragEnd, Cesium.ScreenSpaceEventType.LEFT_UP);

    // Touch handlers for mobile
    screenSpaceHandler.setInputAction(onDragStart, Cesium.ScreenSpaceEventType.PINCH_START);
    screenSpaceHandler.setInputAction(onDragEnd, Cesium.ScreenSpaceEventType.PINCH_END);

    // Configure camera controls
    const controller = viewer.scene.screenSpaceCameraController;

    // Set camera zoom limits
    controller.minimumZoomDistance = CAMERA_LIMITS.MIN_HEIGHT;
    controller.maximumZoomDistance = CAMERA_LIMITS.MAX_HEIGHT;

    // Disable tilt (two-finger drag / ctrl+drag) - not needed for this app
    controller.enableTilt = false;
    controller.tiltEventTypes = [];

    // Improve zoom responsiveness for touch - only wheel and pinch
    controller.zoomEventTypes = [
        Cesium.CameraEventType.WHEEL,
        Cesium.CameraEventType.PINCH
    ];

    // Single finger/mouse drag for rotation only
    controller.rotateEventTypes = [Cesium.CameraEventType.LEFT_DRAG];

    // Reduce inertia for more direct control on touch devices
    controller.inertiaSpin = 0.5;
    controller.inertiaZoom = 0;

    // Audio control event listeners
    DOM.playBtn.addEventListener('click', togglePlayback);
    DOM.volumeSlider.addEventListener('input', updateVolume);
    DOM.lockBtn.addEventListener('click', toggleStationLock);

    // Audio player state event listeners
    DOM.audioPlayer.addEventListener('playing', () => {
        DOM.playBtn.classList.remove('loading');
        DOM.playBtn.classList.add('playing');
        isPlaying = true;
    });

    DOM.audioPlayer.addEventListener('pause', () => {
        DOM.playBtn.classList.remove('playing', 'loading');
        isPlaying = false;
    });

    DOM.audioPlayer.addEventListener('waiting', () => {
        DOM.playBtn.classList.add('loading');
    });

    DOM.audioPlayer.addEventListener('error', (e) => {
        console.error('Audio error:', e);
        DOM.playBtn.classList.remove('loading', 'playing');
    });
}

/**
 * Handles click events on the globe.
 *
 * @param {Object} event - Cesium screen space event
 */
function onClick(event) {
    // Ignore clicks when station is locked
    if (isStationLocked) return;

    const picked = viewer.scene.pick(event.position);

    if (Cesium.defined(picked) && picked.id && picked.id.properties) {
        const station = picked.id.properties.station.getValue();
        if (station) {
            selectStation(station);
            flyToStation(station);
        }
    }
}

/**
 * Handles drag start events.
 */
function onDragStart() {
    isDragging = true;
}

/**
 * Handles drag end events.
 * Triggers snap-to-nearest-station behavior.
 */
function onDragEnd() {
    isDragging = false;
    snapToNearestStation();
}

/**
 * Snaps the camera to center on the nearest station.
 *
 * When the user releases a drag, the camera smoothly animates to
 * center the nearest station in the view.
 */
function snapToNearestStation() {
    if (!kdTree || isStationLocked) return;

    // Get screen center position on globe
    const centerX = viewer.canvas.width / 2;
    const centerY = viewer.canvas.height / 2;

    const ray = viewer.camera.getPickRay(new Cesium.Cartesian2(centerX, centerY));
    if (!ray) return;

    const intersection = viewer.scene.globe.pick(ray, viewer.scene);
    if (!intersection) return;

    // Convert to geographic coordinates
    const cartographic = Cesium.Cartographic.fromCartesian(intersection);
    const lat = Cesium.Math.toDegrees(cartographic.latitude);
    const lon = Cesium.Math.toDegrees(cartographic.longitude);

    // Find nearest station
    const result = kdTree.nearest([lat, lon]);

    if (result.point && result.point.station) {
        const station = result.point.station;
        const cameraHeight = viewer.camera.positionCartographic.height;

        // Animate to center the station
        viewer.camera.flyTo({
            destination: Cesium.Cartesian3.fromDegrees(station.lon, station.lat, cameraHeight),
            duration: 0.5,
            easingFunction: Cesium.EasingFunction.QUADRATIC_OUT
        });
    }
}

/**
 * Flies the camera to a specific station.
 *
 * @param {Station} station - Station to fly to
 */
function flyToStation(station) {
    const cameraHeight = viewer.camera.positionCartographic.height;

    viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(station.lon, station.lat, cameraHeight),
        duration: 1.5
    });
}

/**
 * Scene render callback for continuous station detection.
 *
 * Called every frame to:
 * 1. Update the coordinates display
 * 2. Find and highlight the nearest station
 * 3. Update the tuning ring indicator
 */
function onSceneRender() {
    if (isStationLocked) return;

    // Get screen center position on globe
    const centerX = viewer.canvas.width / 2;
    const centerY = viewer.canvas.height / 2;

    const ray = viewer.camera.getPickRay(new Cesium.Cartesian2(centerX, centerY));
    if (!ray) return;

    const intersection = viewer.scene.globe.pick(ray, viewer.scene);
    if (!intersection) {
        DOM.tuningRing.classList.remove('active', 'tuned');
        return;
    }

    // Convert to geographic coordinates
    const cartographic = Cesium.Cartographic.fromCartesian(intersection);
    const lat = Cesium.Math.toDegrees(cartographic.latitude);
    const lon = Cesium.Math.toDegrees(cartographic.longitude);

    // Update coordinates display
    updateCoordinates(lat, lon);

    // Show tuning ring
    DOM.tuningRing.classList.add('active');

    // Find nearest station
    if (kdTree) {
        const result = kdTree.nearest([lat, lon]);

        // Calculate distance threshold based on zoom level
        const height = cartographic.height || viewer.camera.positionCartographic.height;
        const threshold = Math.max(0.5, height / 1000000);

        if (result.point && result.dist < threshold) {
            selectStation(result.point.station);
            DOM.tuningRing.classList.add('tuned');
            updateHighlightMarker(result.point.station);
        } else {
            DOM.tuningRing.classList.remove('tuned');
        }
    }
}

/**
 * Updates the coordinates display.
 *
 * @param {number} lat - Latitude in degrees
 * @param {number} lon - Longitude in degrees
 */
function updateCoordinates(lat, lon) {
    const latDir = lat >= 0 ? 'N' : 'S';
    const lonDir = lon >= 0 ? 'E' : 'W';
    DOM.coordinates.textContent = `${Math.abs(lat).toFixed(2)}°${latDir}, ${Math.abs(lon).toFixed(2)}°${lonDir}`;
}

/**
 * Updates or creates the highlight marker for the current station.
 *
 * @param {Station|null} station - Station to highlight, or null to remove
 */
function updateHighlightMarker(station) {
    if (!station) {
        if (highlightEntity) {
            stationDataSource.entities.remove(highlightEntity);
            highlightEntity = null;
        }
        return;
    }

    if (!highlightEntity) {
        highlightEntity = stationDataSource.entities.add({
            position: Cesium.Cartesian3.fromDegrees(station.lon, station.lat),
            point: {
                pixelSize: 14,
                color: Cesium.Color.fromCssColorString('#00d4ff'),
                outlineColor: Cesium.Color.WHITE,
                outlineWidth: 2,
                disableDepthTestDistance: Number.POSITIVE_INFINITY
            }
        });
    } else {
        highlightEntity.position = Cesium.Cartesian3.fromDegrees(station.lon, station.lat);
    }
}

/* =============================================================================
   STATION SELECTION
   ============================================================================= */

/**
 * Converts a country code to a flag emoji.
 *
 * Uses the regional indicator symbol characters to create flag emojis.
 * Works by offsetting ASCII letters to their corresponding regional indicator pairs.
 *
 * @param {string} countryCode - ISO 3166-1 alpha-2 country code
 * @returns {string} Flag emoji or empty string if invalid
 *
 * @example
 * getCountryFlag('US') // Returns '🇺🇸'
 * getCountryFlag('GB') // Returns '🇬🇧'
 */
function getCountryFlag(countryCode) {
    if (!countryCode || countryCode.length !== 2) return '';

    const codePoints = countryCode
        .toUpperCase()
        .split('')
        .map(char => 127397 + char.charCodeAt(0));

    return String.fromCodePoint(...codePoints);
}

/**
 * Selects a station and updates the UI.
 *
 * @param {Station} station - Station to select
 */
function selectStation(station) {
    if (currentStation?.id === station.id) return;

    currentStation = station;

    const flag = getCountryFlag(station.countryCode);

    // Update station info panel
    DOM.stationName.textContent = station.name;
    DOM.stationLocation.textContent = station.state || station.country || 'Unknown Location';
    DOM.stationCountry.textContent = `${flag} ${station.country || ''}`;
    DOM.stationCodec.textContent = station.codec + (station.bitrate ? ` ${station.bitrate}kbps` : '');
    DOM.stationPanel.classList.add('visible');
    DOM.instructions.classList.add('hidden');

    // Enable/disable play button based on stream availability
    DOM.playBtn.disabled = !station.url;

    // Reset now playing display
    DOM.nowPlaying.textContent = '';
    DOM.nowPlaying.classList.remove('visible');

    // Auto-tune: automatically start playback
    if (station.url) {
        playStation(station);
    }
}

/* =============================================================================
   AUDIO PLAYBACK
   ============================================================================= */

/**
 * Toggles audio playback.
 */
function togglePlayback() {
    if (!currentStation?.url) return;

    if (isPlaying) {
        DOM.audioPlayer.pause();
    } else {
        playStation(currentStation);
    }
}

/**
 * Starts playing a station's audio stream.
 *
 * @param {Station} station - Station to play
 */
function playStation(station) {
    if (!station.url) {
        DOM.nowPlaying.textContent = 'Demo station - no stream available';
        DOM.nowPlaying.classList.add('visible');
        return;
    }

    DOM.playBtn.classList.add('loading');

    // Initialize audio analyser for visualization
    setupAudioAnalyser();

    // Start playback
    DOM.audioPlayer.src = station.url;
    DOM.audioPlayer.load();
    DOM.audioPlayer.play().catch(error => {
        console.error('Playback failed:', error);
        DOM.playBtn.classList.remove('loading');
    });

    // Update system media controls
    setupMediaSession(station);
}

/**
 * Configures the Media Session API for system media controls.
 *
 * Provides metadata and action handlers for system-level media controls
 * (lock screen, notification center, etc.).
 *
 * @param {Station} station - Currently playing station
 */
function setupMediaSession(station) {
    if (!('mediaSession' in navigator)) return;

    navigator.mediaSession.metadata = new MediaMetadata({
        title: station.name,
        artist: station.country || 'Internet Radio',
        album: 'AskReza.Radio',
        artwork: station.favicon ? [
            { src: station.favicon, sizes: '96x96', type: 'image/png' },
            { src: station.favicon, sizes: '128x128', type: 'image/png' }
        ] : []
    });

    navigator.mediaSession.setActionHandler('play', () => DOM.audioPlayer.play());
    navigator.mediaSession.setActionHandler('pause', () => DOM.audioPlayer.pause());
}

/**
 * Initializes the Web Audio API analyser for visualization.
 *
 * Creates an audio graph: MediaElement -> Analyser -> Destination
 * The analyser provides frequency data for the wave ring animation.
 */
function setupAudioAnalyser() {
    if (!audioContext) {
        try {
            audioContext = new (window.AudioContext || window.webkitAudioContext)();
            audioAnalyser = audioContext.createAnalyser();
            audioAnalyser.fftSize = 256;
            audioAnalyser.smoothingTimeConstant = 0.8;
            frequencyData = new Uint8Array(audioAnalyser.frequencyBinCount);

            audioSource = audioContext.createMediaElementSource(DOM.audioPlayer);
            audioSource.connect(audioAnalyser);
            audioAnalyser.connect(audioContext.destination);
        } catch (e) {
            console.warn('Could not set up audio analyser:', e);
        }
    }

    // Resume audio context if suspended (required after user interaction)
    if (audioContext && audioContext.state === 'suspended') {
        audioContext.resume();
    }
}

/**
 * Calculates the current audio pulse level for visualization.
 *
 * Analyzes bass frequencies (first 8 bins) and applies smoothing
 * to create a responsive but smooth pulse effect.
 *
 * @returns {number} Pulse level (0.0 - 1.0)
 */
function getAudioPulse() {
    if (!audioAnalyser || !frequencyData || !isPlaying) {
        // Decay when not playing
        lastPulse *= 0.85;
        return lastPulse;
    }

    audioAnalyser.getByteFrequencyData(frequencyData);

    // Calculate bass level (first 8 frequency bins)
    let bass = 0;
    for (let i = 0; i < 8; i++) {
        bass += frequencyData[i];
    }
    bass /= 8;

    // Apply non-linear scaling and boost
    let pulse = Math.pow(bass / 255, 0.95);
    pulse = Math.min(1.0, pulse * 2.8);

    // Smooth transitions (fast attack, slow release)
    if (pulse > lastPulse) {
        lastPulse = pulse;
    } else {
        lastPulse = lastPulse * 0.92 + pulse * 0.08;
    }

    return lastPulse;
}

/**
 * Updates the audio player volume from the slider.
 */
function updateVolume() {
    DOM.audioPlayer.volume = DOM.volumeSlider.value / 100;
}

/**
 * Toggles the station lock state.
 *
 * When locked, the station won't change as the user navigates.
 */
function toggleStationLock() {
    isStationLocked = !isStationLocked;
    DOM.lockBtn.classList.toggle('locked', isStationLocked);
    DOM.tuningRing.classList.toggle('locked', isStationLocked);
}

/* =============================================================================
   LOADING SCREEN
   ============================================================================= */

/**
 * Updates the loading status message and progress target.
 *
 * @param {string} message - Status message to display
 * @param {number} progress - Target progress percentage (0-100)
 */
function updateLoadingStatus(message, progress) {
    DOM.loadingStatus.textContent = message;
    targetLoadingProgress = progress;
}

/**
 * Animates the loading progress bar.
 *
 * Uses exponential easing for smooth progress animation.
 * Slower easing (0.05) for a more satisfying loading experience.
 */
function animateLoadingProgress() {
    const diff = targetLoadingProgress - currentLoadingProgress;
    currentLoadingProgress += diff * 0.05;  // Slower easing for longer animation

    DOM.loadingProgress.style.width = `${currentLoadingProgress}%`;

    if (currentLoadingProgress < 99.5) {
        loadingAnimationFrame = requestAnimationFrame(animateLoadingProgress);
    } else {
        currentLoadingProgress = 100;
        DOM.loadingProgress.style.width = '100%';
    }
}

/**
 * Starts the loading progress animation.
 */
function startLoadingAnimation() {
    if (!loadingAnimationFrame) {
        animateLoadingProgress();
    }
    startFactRotation();
}

/**
 * Generates a random FM radio frequency between 87.5 and 108.0 MHz.
 *
 * @returns {string} Formatted frequency string (e.g., "94.7")
 */
function generateRandomFrequency() {
    // FM band ranges from 87.5 to 108.0 MHz
    // Frequencies are typically in 0.1 MHz increments (odd decimals in US)
    const min = 875;
    const max = 1080;
    const freq = Math.floor(Math.random() * (max - min + 1)) + min;
    return (freq / 10).toFixed(1);
}

/**
 * Randomizes the floating frequency displays in the loading screen.
 * Called at startup and periodically during loading.
 */
function randomizeFloatingFrequencies() {
    const freqElements = document.querySelectorAll('.floating-frequencies .freq');
    freqElements.forEach(el => {
        el.textContent = generateRandomFrequency();
    });
}

/**
 * Starts rotating through fun radio facts.
 * Changes fact every 4 seconds with fade animation.
 */
function startFactRotation() {
    if (!DOM.radioFact) return;

    const factText = DOM.radioFact.querySelector('.fact-text');
    if (!factText) return;

    // Initialize random frequencies
    randomizeFloatingFrequencies();

    // Show first fact immediately
    currentFactIndex = Math.floor(Math.random() * RADIO_FACTS.length);
    factText.textContent = RADIO_FACTS[currentFactIndex];

    // Rotate through facts and randomize frequencies
    factRotationInterval = setInterval(() => {
        // Fade out
        DOM.radioFact.style.opacity = '0';

        // Randomize frequencies each cycle
        randomizeFloatingFrequencies();

        setTimeout(() => {
            // Change fact
            currentFactIndex = (currentFactIndex + 1) % RADIO_FACTS.length;
            factText.textContent = RADIO_FACTS[currentFactIndex];

            // Fade in
            DOM.radioFact.style.opacity = '1';
        }, 300);
    }, 4000);
}

/**
 * Stops the fact rotation interval.
 */
function stopFactRotation() {
    if (factRotationInterval) {
        clearInterval(factRotationInterval);
        factRotationInterval = null;
    }
}

/**
 * Hides the loading screen after a brief delay.
 * Includes a minimum display time to let users enjoy the animation.
 */
function hideLoading() {
    if (loadingAnimationFrame) {
        cancelAnimationFrame(loadingAnimationFrame);
        loadingAnimationFrame = null;
    }

    stopFactRotation();

    // Longer delay to appreciate the loading animation
    setTimeout(() => {
        DOM.loadingScreen.classList.add('hidden');
    }, 800);
}

/* =============================================================================
   STATION FILTERING
   ============================================================================= */

/**
 * Filters stations by category/genre.
 *
 * @param {string} filterType - Filter category ('all' or a genre tag)
 */
function filterStations(filterType) {
    currentFilter = filterType;

    if (filterType === 'all') {
        filteredStations = [...stations];
    } else {
        filteredStations = stations.filter(s =>
            s.tags && s.tags.includes(filterType.toLowerCase())
        );
    }

    DOM.stationCount.textContent = `${filteredStations.length.toLocaleString()} stations`;
    createStationMarkers(filteredStations);

    // Update filter button states
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.filter === filterType);
    });

    console.log(`Filtered to ${filteredStations.length} ${filterType} stations`);
}

/**
 * Creates the station filter button UI.
 *
 * Dynamically generates filter buttons based on STATION_TYPES.
 * Hidden by default on mobile devices.
 */
function createFilterButtons() {
    const filterContainer = document.createElement('div');
    filterContainer.className = 'filter-container';

    if (isMobile) {
        filterContainer.classList.add('hidden');
    }

    filterContainer.innerHTML = `
        <div class="filter-buttons">
            ${STATION_TYPES.map(type =>
                `<button class="filter-btn ${type === 'all' ? 'active' : ''}" data-filter="${type}">
                    ${type.charAt(0).toUpperCase() + type.slice(1)}
                </button>`
            ).join('')}
        </div>
    `;

    document.body.appendChild(filterContainer);

    // Add click handlers
    filterContainer.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => filterStations(btn.dataset.filter));
    });
}

/* =============================================================================
   APPLICATION INITIALIZATION
   ============================================================================= */

/**
 * Main application initialization function.
 *
 * Orchestrates the startup sequence:
 * 1. Initialize the Cesium globe
 * 2. Create the wave visualization canvas
 * 3. Fetch station data from the API
 * 4. Set up user interactions
 * 5. Create the filter UI
 * 6. Hide the loading screen
 *
 * @async
 */
async function init() {
    console.log('=== AskReza.Radio Initializing ===');
    console.log('Creating 3D globe with MapTiler tiles...');

    updateLoadingStatus('Powering up transmitter...', 5);
    startLoadingAnimation();

    // Initialize Cesium globe
    const globeInitialized = initGlobe();
    if (!globeInitialized) {
        console.error('Failed to initialize globe');
        return;
    }

    console.log('Globe initialized with MapTiler imagery');

    // Create background starfield
    createStarCanvas();
    console.log('Starfield background initialized');

    // Create radio wave overlay
    createWaveCanvas();
    console.log('Radio wave rings initialized');

    // Fetch station data
    await fetchStations();

    // Set up user interactions
    initInteractions();

    // Create filter UI
    createFilterButtons();

    // Initialize audio volume
    DOM.audioPlayer.volume = DOM.volumeSlider.value / 100;

    // Hide loading screen
    hideLoading();

    console.log('=== AskReza.Radio Ready - MapTiler Globe Active ===');
}

// Start the application
init();
