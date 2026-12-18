/**
 * Light Products Catalog
 *
 * All specs sourced from manufacturer product pages (Astera + FUEL Lighting).
 * See `sourceUrl` on each product. Not hardcoded in components — single source
 * of truth for the /products page.
 */

export type Accent = 'amber' | 'violet' | 'cyan' | 'rose' | 'emerald' | 'sunset';

export interface ProductSpec {
  label: string;
  value: string;
  /** 0–5 emphasis for large display. 5 = hero stat. */
  emphasis?: number;
}

export interface ProductRuntime {
  brightness: string; // e.g. "100%"
  hours: string;      // e.g. "2h 50m"
}

export interface Product {
  /** URL slug — lowercase, hyphenated */
  slug: string;
  /** Display name used in the inventory (matches lib/types.ts STANDARD_COUNTS keys) */
  inventoryName: string;
  /** Manufacturer product name */
  productName: string;
  /** Manufacturer brand */
  brand: string;
  /** One-line positioning statement */
  tagline: string;
  /** Short marketing paragraph for detail hero */
  description: string;
  /** 2–4 sentence longer copy */
  story: string;
  /** Accent color theme for this product's beam & gradient */
  accent: Accent;
  /** Ordering on the index page */
  order: number;
  /** Link to manufacturer product page (source of truth for specs) */
  sourceUrl: string;
  /** Local path to real product photo (under /public/products/) */
  image: string;
  /**
   * CSS `object-position` and `object-fit` hints for the photo. Some source
   * photos have marketing text overlays — the position/fit crops them out.
   */
  imageFit?: 'contain' | 'cover';
  imagePosition?: string;
  /**
   * Scale factor (relative to 1) applied to the photo inside its container.
   * Used to push wide/contextual photos closer so the fixture itself fills
   * more of the frame.
   */
  imageScale?: number;
  /** Hero stats shown on the detail page (up to 4) */
  heroStats: { label: string; value: string; unit?: string }[];
  /** Feature bullets */
  features: string[];
  /** Full spec sheet grouped by section */
  specs: {
    group: string;
    items: ProductSpec[];
  }[];
  /** Runtime curve (if published) */
  runtime?: ProductRuntime[];
}

// ─── Accent palette ──────────────────────────────────────────────────────────
// Each product gets its own beam color. These are tuned so the detail page
// feels like walking around a different bulb in a dark studio.
export const ACCENT_META: Record<Accent, {
  rgb: string;
  rgbSoft: string;
  beam: string;
  gradient: string;
}> = {
  amber: {
    rgb: '255, 176, 78',
    rgbSoft: '255, 196, 120',
    beam: 'radial-gradient(ellipse at center top, rgba(255,176,78,0.45), transparent 60%)',
    gradient: 'linear-gradient(135deg, #3a2410 0%, #0a0a0a 60%)',
  },
  violet: {
    rgb: '170, 120, 255',
    rgbSoft: '190, 150, 255',
    beam: 'radial-gradient(ellipse at center top, rgba(170,120,255,0.40), transparent 60%)',
    gradient: 'linear-gradient(135deg, #1a1030 0%, #0a0a0a 60%)',
  },
  cyan: {
    rgb: '80, 200, 255',
    rgbSoft: '140, 220, 255',
    beam: 'radial-gradient(ellipse at center top, rgba(80,200,255,0.38), transparent 60%)',
    gradient: 'linear-gradient(135deg, #08222e 0%, #0a0a0a 60%)',
  },
  rose: {
    rgb: '255, 100, 150',
    rgbSoft: '255, 150, 180',
    beam: 'radial-gradient(ellipse at center top, rgba(255,100,150,0.40), transparent 60%)',
    gradient: 'linear-gradient(135deg, #2e0c18 0%, #0a0a0a 60%)',
  },
  emerald: {
    rgb: '90, 220, 160',
    rgbSoft: '140, 235, 190',
    beam: 'radial-gradient(ellipse at center top, rgba(90,220,160,0.38), transparent 60%)',
    gradient: 'linear-gradient(135deg, #082820 0%, #0a0a0a 60%)',
  },
  sunset: {
    rgb: '255, 130, 90',
    rgbSoft: '255, 170, 130',
    beam: 'radial-gradient(ellipse at center top, rgba(255,130,90,0.42), transparent 60%)',
    gradient: 'linear-gradient(135deg, #2e1410 0%, #0a0a0a 60%)',
  },
};

// ─── Products ────────────────────────────────────────────────────────────────
export const PRODUCTS: Product[] = [
  {
    slug: 'ax5',
    inventoryName: 'AX5',
    productName: 'AX5 TriplePAR',
    brand: 'Astera',
    tagline: 'The perfect battery PAR.',
    description:
      'A 45W RGBAW battery PAR engineered for event and film work. Twenty hours of runtime, CRMX wireless, and a creamy 13° beam that photographs beautifully.',
    story:
      'Three individually addressable PAR heads. One battery. No cables. The AX5 is the workhorse of the Astera line — the fixture we reach for when the shot needs warmth, punch, and the confidence that it will still be running at last call.',
    accent: 'amber',
    order: 1,
    sourceUrl: 'https://astera-led.com/products/ax5-triplepar/specs/',
    image: '/products/ax5.png',
    imageFit: 'contain',
    imageScale: 0.95,
    heroStats: [
      { label: 'LED Power', value: '45', unit: 'W' },
      { label: 'Runtime', value: '20', unit: 'hrs' },
      { label: 'CCT Range', value: '2480–7100', unit: 'K' },
      { label: 'CRI', value: '≥92' },
    ],
    features: [
      'RGBAW color mixing',
      'CRMX + UHF wireless, 300m range',
      'IP65 — rain, dust, backstage chaos',
      'AsteraApp, wired DMX, IR, onboard panel',
      'PowerCON TRUE1 pass-through',
    ],
    specs: [
      {
        group: 'Optical',
        items: [
          { label: 'LED Engine', value: 'RGBAW' },
          { label: 'Total LED Power', value: '45 W' },
          { label: 'Beam Angle', value: '13°' },
          { label: 'CRI', value: '≥92' },
          { label: 'Strobe', value: '0–25 Hz' },
          { label: 'Luminous Flux (3200K)', value: '1,080 lm' },
          { label: 'Luminous Flux (5500K)', value: '1,413 lm' },
          { label: 'Output @ 2m (5500K)', value: '5,151 lx' },
          { label: 'Color Temperature', value: '2480 – 7100 K' },
        ],
      },
      {
        group: 'Power & Battery',
        items: [
          { label: 'Runtime', value: 'Up to 20 hours' },
          { label: 'Battery Lifetime', value: '70% after 300 cycles' },
          { label: 'Charging Time', value: '≈5 hours' },
          { label: 'AC Input', value: '90–264 VAC' },
          { label: 'Connector', value: 'PowerCON TRUE1 IN/OUT' },
        ],
      },
      {
        group: 'Control',
        items: [
          { label: 'Wireless', value: 'CRMX + UHF (LumenRadio)' },
          { label: 'Frequency', value: '863–870 MHz' },
          { label: 'Range', value: 'Up to 300 m' },
          { label: 'Wired', value: 'DMX + IR' },
        ],
      },
      {
        group: 'Physical',
        items: [
          { label: 'Weight', value: '3.4 kg / 7.5 lbs' },
          { label: 'Dimensions', value: 'Ø153.2 mm × 140.5 mm' },
          { label: 'Housing', value: 'Aluminum' },
          { label: 'IP Rating', value: 'IP65' },
          { label: 'Operating Temp', value: '0 – 40 °C' },
        ],
      },
    ],
  },

  {
    slug: 'ax1-pixeltube',
    inventoryName: 'Pixel Tube',
    productName: 'AX1 PixelTube',
    brand: 'Astera',
    tagline: 'One meter of light. Sixteen pixels. Zero cables.',
    description:
      'The original Titan Tube. A 1-meter 28W RGBW tube with 16 individually addressable pixels and the same legendary LumenRadio wireless that made Astera a household name on set.',
    story:
      'Sixteen pixels. One hundred and eighty degrees of beam. The AX1 disappears into any set and turns every frame into something cinematic. We ship these in 8-packs because once you have one, you want an army of them.',
    accent: 'violet',
    order: 2,
    sourceUrl: 'https://astera-led.com/products/ax1-pixeltube/specs/',
    image: '/products/ax1-pixeltube.png',
    imageFit: 'contain',
    imageScale: 1.05,
    heroStats: [
      { label: 'Pixels', value: '16' },
      { label: 'Runtime', value: '20', unit: 'hrs' },
      { label: 'Length', value: '1', unit: 'm' },
      { label: 'Beam', value: '180', unit: '°' },
    ],
    features: [
      '16 individually addressable pixel segments',
      'RGBW full-spectrum mixing',
      'IP65 rated (charging port plugged)',
      '50,000 hour LED lifetime',
      'IR, app, wireless DMX control',
    ],
    specs: [
      {
        group: 'Optical',
        items: [
          { label: 'LED Engine', value: 'RGBW' },
          { label: 'Total LED Power', value: '28 W' },
          { label: 'Pixels', value: '16 segments' },
          { label: 'Beam Angle', value: '180°' },
          { label: 'CRI', value: 'Up to 88' },
          { label: 'Luminous Flux', value: '695 lm' },
          { label: 'Output @ 1m (5500K)', value: '253 lx' },
        ],
      },
      {
        group: 'Power & Battery',
        items: [
          { label: 'Runtime', value: 'Up to 20 hours' },
          { label: 'LED Lifetime', value: '50,000 hours' },
          { label: 'Battery Lifetime', value: '70% after 300 cycles' },
          { label: 'Charging Time', value: '≈7 hours' },
        ],
      },
      {
        group: 'Control',
        items: [
          { label: 'Wireless', value: 'CRMX + UHF + 2.4 GHz' },
          { label: 'Frequency', value: '865–870 / 902–928 / 2.4 GHz' },
          { label: 'Range', value: 'Up to 300 m' },
          { label: 'Wired', value: 'DMX + IR + App' },
        ],
      },
      {
        group: 'Physical',
        items: [
          { label: 'Weight', value: '1 kg / 2.2 lbs' },
          { label: 'Dimensions', value: 'Ø42 mm × 1035 mm' },
          { label: 'IP Rating', value: 'IP65' },
          { label: 'Operating Temp', value: '0 – 40 °C' },
        ],
      },
    ],
  },

  {
    slug: 'ax2-pixelbar',
    inventoryName: 'AX2',
    productName: 'AX2 PixelBar',
    brand: 'Astera',
    tagline: 'A wireless wash bar, built for big rooms.',
    description:
      'A linear LED wash bar with individually addressable pixels, a 21° beam, and full-spectrum RGB Mint Amber color mixing. 50 cm and 100 cm configurations.',
    story:
      'The PixelBar is the fixture you rig once and forget about. Sixteen pixels of pure output on the 1-meter, CRMX wireless control, and a twenty-hour battery — and it still fits in a flight case like a paperback.',
    accent: 'cyan',
    order: 3,
    sourceUrl: 'https://astera-led.com/products/ax2-pixelbar/specs/',
    image: '/products/ax2-pixelbar.png',
    imageFit: 'contain',
    imageScale: 1.1,
    heroStats: [
      { label: 'LED Power', value: '160', unit: 'W' },
      { label: 'Pixels', value: '16' },
      { label: 'Flux', value: '4,530', unit: 'lm' },
      { label: 'CRI', value: '≥96' },
    ],
    features: [
      'Individually addressable pixels',
      'RGB Mint Amber engine for photographic color',
      'IP65 — built for the road',
      'CRMX + UHF wireless, 300m range',
      '20 hour battery runtime',
      '50cm and 100cm configurations',
    ],
    specs: [
      {
        group: 'Optical',
        items: [
          { label: 'LED Engine', value: 'RGB Mint Amber' },
          { label: 'Total LED Power', value: '160 W (100cm) · 80 W (50cm)' },
          { label: 'Pixels', value: '16 (100cm) · 8 (50cm)' },
          { label: 'Beam Angle', value: '21°' },
          { label: 'CRI / TLCI', value: '≥96' },
          { label: 'Luminous Flux (5500K, 100cm)', value: '4,530 lm' },
          { label: 'Luminous Flux (5500K, 50cm)', value: '2,265 lm' },
          { label: 'Output @ 1m (5500K, 100cm)', value: '22,025 lx' },
          { label: 'Strobe', value: '0–25 Hz' },
        ],
      },
      {
        group: 'Power & Battery',
        items: [
          { label: 'Runtime', value: 'Up to 20 hours' },
          { label: 'Runtime (Max)', value: '2 h 50 m' },
          { label: 'Battery Lifetime', value: '70% after 300 cycles' },
          { label: 'Charging Time', value: '5 hours' },
          { label: 'AC Input', value: '96–264 VAC, 50/60 Hz' },
        ],
      },
      {
        group: 'Control',
        items: [
          { label: 'Wireless', value: 'CRMX + UHF' },
          { label: 'Range', value: 'Up to 300 m' },
        ],
      },
      {
        group: 'Physical',
        items: [
          { label: 'Weight (100cm)', value: '7.4 kg / 16.3 lbs' },
          { label: 'Weight (50cm)', value: '4.5 kg / 9.9 lbs' },
          { label: 'Dimensions (100cm)', value: '1000 × 165 × 65 mm' },
          { label: 'Dimensions (50cm)', value: '500 × 165 × 65 mm' },
          { label: 'IP Rating', value: 'IP65' },
          { label: 'Operating Temp', value: '0 – 40 °C' },
        ],
      },
    ],
    runtime: [
      { brightness: '100%', hours: '2 h 50 m' },
      { brightness: '50%',  hours: '6 h' },
      { brightness: '25%',  hours: '12 h' },
      { brightness: '10%',  hours: '20 h' },
    ],
  },

  {
    slug: 'plutofresnel',
    inventoryName: 'Plutos',
    productName: 'PlutoFresnel AF80',
    brand: 'Astera',
    tagline: 'A 300 W tungsten Fresnel, without the cable.',
    description:
      'An 80W RGBMA battery Fresnel that matches the output of a 300W tungsten fixture. Zoomable from 15° to 60°, foldable legs, detachable yoke, and AsteraApp control.',
    story:
      'The PlutoFresnel is what happens when cinematographers get exactly the light they keep asking for. Full color, cinema-grade CRI, and a 15–60° zoom — all running on a battery that lasts the entire shoot day.',
    accent: 'sunset',
    order: 4,
    sourceUrl: 'https://astera-led.com/products/plutofresnel/specs/',
    image: '/products/plutofresnel.png',
    imageFit: 'contain',
    imageScale: 0.95,
    heroStats: [
      { label: 'LED Power', value: '105', unit: 'W' },
      { label: 'Flux', value: '2,847', unit: 'lm' },
      { label: 'Zoom', value: '15–60', unit: '°' },
      { label: 'CRI', value: '≥96' },
    ],
    features: [
      'Matches a 300W tungsten Fresnel',
      'RGB Mint Amber color engine',
      'Foldable legs + detachable yoke',
      'CRMX, UHF, Bluetooth, WiFi wireless',
      'AsteraApp + wired DMX + onboard panel',
      'Seamless Runtime mode up to 20 hours',
    ],
    specs: [
      {
        group: 'Optical',
        items: [
          { label: 'LED Engine', value: 'RGB Mint Amber' },
          { label: 'Total LED Power', value: '105 W' },
          { label: 'Power Draw', value: '80 W' },
          { label: 'Beam Angle', value: '15° – 60° (zoom)' },
          { label: 'CRI (Ra) / TLCI', value: '≥96' },
          { label: 'Luminous Flux (5500K)', value: '2,847 lm' },
          { label: 'Output @ 1m (15°, 5500K)', value: '38,167 lx' },
          { label: 'Output @ 1m (35°, 5500K)', value: '10,028 lx' },
          { label: 'Output @ 1m (60°, 5500K)', value: '2,872 lx' },
          { label: 'Color Temperatures', value: '3200 / 4000 / 5600 K' },
        ],
      },
      {
        group: 'Power & Battery',
        items: [
          { label: 'Runtime (Max)', value: '3 hours' },
          { label: 'Runtime (Seamless)', value: 'Up to 20 hours' },
          { label: 'Battery Lifetime', value: '80% after 400 cycles' },
          { label: 'Charging Time', value: '3.5 hours' },
          { label: 'DC Input', value: '24 VDC, 80 W' },
        ],
      },
      {
        group: 'Control',
        items: [
          { label: 'Wireless', value: 'CRMX + UHF + Bluetooth + WiFi' },
          { label: 'Wired', value: 'DMX, onboard panel, AsteraApp' },
        ],
      },
      {
        group: 'Physical',
        items: [
          { label: 'Weight', value: '4.637 kg / 10.22 lbs' },
          { label: 'With Yoke + Accessories', value: '6.493 kg / 14.31 lbs' },
          { label: 'Dimensions', value: '281.9 × 153.5 × 161.8 mm' },
          { label: 'IP Rating', value: 'IP55 (with accessories)' },
          { label: 'Operating Temp', value: '0 – 40 °C' },
        ],
      },
    ],
    runtime: [
      { brightness: '100%', hours: '3 h' },
      { brightness: '50%',  hours: '7 h' },
      { brightness: 'Seamless', hours: '20 h' },
    ],
  },

  {
    slug: 'pixelbrick',
    inventoryName: 'Pixel Brick',
    productName: 'PixelBrick',
    brand: 'Astera',
    tagline: 'A pocket-sized PAR that punches far above its weight.',
    description:
      'A compact battery-powered PAR with a full RGB Mint Amber engine, CRI ≥96, and a 13° beam — all in a fixture small enough to hide behind a centerpiece.',
    story:
      'The PixelBrick is proof that the best tool is often the smallest one. It stacks for transport, mounts anywhere, and holds its own next to full-size fixtures on camera. We keep six cases of them on every truck.',
    accent: 'rose',
    order: 5,
    sourceUrl: 'https://astera-led.com/products/pixelbrick/specs/',
    image: '/products/pixelbrick.png',
    imageFit: 'contain',
    imageScale: 0.92,
    heroStats: [
      { label: 'LED Power', value: '15', unit: 'W' },
      { label: 'Runtime', value: '20', unit: 'hrs' },
      { label: 'CRI', value: '≥96' },
      { label: 'Weight', value: '1.12', unit: 'kg' },
    ],
    features: [
      'RGB Mint Amber full-spectrum color',
      '2700K / 3200K / 5500K white points',
      '13° beam, 25° field',
      'CRMX, UHF, Bluetooth, WiFi wireless',
      'IP65 with accessories',
      'Stackable for transport',
    ],
    specs: [
      {
        group: 'Optical',
        items: [
          { label: 'LED Engine', value: 'RGB Mint Amber' },
          { label: 'Total LED Power', value: '15 W' },
          { label: 'Power Draw', value: '12 W' },
          { label: 'Max Consumption', value: '20 W' },
          { label: 'Pixels', value: '1' },
          { label: 'Beam Angle', value: '13°' },
          { label: 'Field Angle', value: '25°' },
          { label: 'CRI / TLCI', value: '≥96' },
          { label: 'Strobe', value: '0 – 25 Hz' },
          { label: 'Luminous Flux (3200K)', value: '475 lm' },
          { label: 'Luminous Flux (2700K)', value: '405 lm' },
          { label: 'Output @ 1m (3200K)', value: '7,144 lx' },
        ],
      },
      {
        group: 'Power & Battery',
        items: [
          { label: 'Runtime', value: 'Up to 20 hours' },
          { label: 'Battery Lifetime', value: '70% after 300 cycles' },
          { label: 'DC Input', value: '24 VDC – 0.8 A' },
        ],
      },
      {
        group: 'Control',
        items: [
          { label: 'Wireless', value: 'CRMX + UHF + Bluetooth + WiFi' },
          { label: 'Range (CRMX)', value: 'Up to 300 m' },
          { label: 'Range (Bluetooth)', value: 'Up to 3 m' },
        ],
      },
      {
        group: 'Physical',
        items: [
          { label: 'Weight', value: '1.12 kg / 2.47 lbs' },
          { label: 'Dimensions', value: '91 × 91 × 94 mm' },
          { label: 'IP Rating', value: 'IP65 (with accessories)' },
          { label: 'Operating Temp', value: '0 – 40 °C' },
        ],
      },
    ],
  },

  {
    slug: 'dacore',
    inventoryName: 'Dacore',
    productName: 'DaCore Wireless Lightbulb',
    brand: 'FUEL Lighting',
    tagline: 'A wireless 2200K lightbulb, with a flicker you can feel.',
    description:
      'The DaCore is a battery-powered LED lightbulb built for hanging installations and tabletop designs. Warm 2200K white with a fully-dimmable candle flicker mode that reads as real flame on camera.',
    story:
      'When the design needs a thousand warm points of light and a power drop is out of the question, we reach for DaCores. They hang from chandeliers, glow inside lampshades, line the pathway, and sit inside floral centerpieces — and they all quietly run on battery for an entire reception.',
    accent: 'sunset',
    order: 6,
    sourceUrl: 'https://fuellighting.com/products/dacore-wireless-lightbulb',
    image: '/products/dacore2.png',
    imageFit: 'contain',
    imageScale: 0.9,
    heroStats: [
      { label: 'Kelvin', value: '2200', unit: 'K' },
      { label: 'Runtime', value: '14', unit: 'hrs' },
      { label: 'Weight', value: '8.3', unit: 'oz' },
      { label: 'Mode', value: 'Flicker' },
    ],
    features: [
      '360° radiating warm white',
      'Dimmable candle flicker effect',
      'Hanger + shade mount included',
      'IR remote control',
      'Ideal for chandeliers, lampshades, centerpieces',
    ],
    specs: [
      {
        group: 'Optical',
        items: [
          { label: 'Color Temperature', value: '2200 K (warm white)' },
          { label: 'Emission', value: '360° radial' },
          { label: 'Modes', value: 'Constant + Candle Flicker' },
        ],
      },
      {
        group: 'Power & Battery',
        items: [
          { label: 'Runtime', value: '14 hours at full' },
          { label: 'Runtime (dimmed)', value: 'Extendable to days' },
        ],
      },
      {
        group: 'Physical',
        items: [
          { label: 'Weight', value: '8.3 oz / 235 g' },
          { label: 'Dimensions (body)', value: '3.25" W × 2.4" H' },
          { label: 'Dimensions (w/ bulb)', value: '3.25" W × 4.75" H' },
          { label: 'Mounting', value: 'Hanger + shade mount' },
        ],
      },
      {
        group: 'Control',
        items: [
          { label: 'Control', value: 'IR remote' },
          { label: 'Dimming', value: 'Fully dimmable' },
        ],
      },
    ],
  },

  {
    slug: 'angle-light',
    inventoryName: 'Pinspot',
    productName: 'Angle Light',
    brand: 'FUEL Lighting',
    tagline: 'The pinspot that disappears into the design.',
    description:
      'A battery-powered LED pinspot with a tight fixed beam and a powerful magnetic base. 2700K warm white that reads like a dimmed incandescent on camera. IR remote with 4-zone grouping.',
    story:
      'The Angle Light is the fixture that made wireless pinspotting practical. Mount it magnetically under a table, behind a riser, or on a truss — it throws a controlled beam with a bright core and a soft edge, no spill. We run hundreds of them across every event.',
    accent: 'amber',
    order: 7,
    sourceUrl: 'https://fuellighting.com/collections/angle-light-m',
    image: '/products/angle-light.png',
    imageFit: 'contain',
    imageScale: 0.85,
    heroStats: [
      { label: 'Kelvin', value: '2700', unit: 'K' },
      { label: 'Runtime', value: '14', unit: 'hrs' },
      { label: 'Beam', value: 'Fixed' },
      { label: 'Control', value: '4-Zone IR' },
    ],
    features: [
      'Tight fixed-beam pinspot',
      '2700K warm white — reads like dimmed incandescent',
      'Powerful magnetic mounting base',
      '4-zone (A/B/C/D) IR remote control',
      'Fully dimmable',
      'Aluminum body, built for the road',
    ],
    specs: [
      {
        group: 'Optical',
        items: [
          { label: 'Beam Type', value: 'Fixed narrow beam' },
          { label: 'Color Temperature', value: '2700 K' },
          { label: 'Brightness', value: 'Matches 35 W halogen pinspot' },
        ],
      },
      {
        group: 'Power & Battery',
        items: [
          { label: 'Runtime', value: '14 hours at full' },
          { label: 'Battery', value: 'Rechargeable lithium' },
        ],
      },
      {
        group: 'Control',
        items: [
          { label: 'Remote', value: 'IR with 4-zone grouping (A/B/C/D)' },
          { label: 'Dimming', value: 'Fully dimmable' },
        ],
      },
      {
        group: 'Physical',
        items: [
          { label: 'Housing', value: 'Aluminum' },
          { label: 'Base', value: 'Powerful magnetic mount' },
        ],
      },
    ],
  },

  {
    slug: 'dual-beam',
    inventoryName: 'Dual Beam',
    productName: 'Dual-Beam Wireless Fixture',
    brand: 'FUEL Lighting',
    tagline: 'Umbrella, centerpiece, candle, cocktail — one light.',
    description:
      'A wireless battery-powered table and umbrella light system used across restaurants, weddings, and outdoor dining. 2700K warm white or Turtle Safe Amber, with runtime measured in days at dimmed output.',
    story:
      'The Dual-Beam is the fixture we put on a table and forget. It mounts inside an umbrella, clamps to a centerpiece, or sits inside a votive — and it runs all night, every night, on a single charge.',
    accent: 'emerald',
    order: 8,
    sourceUrl: 'https://fuellighting.com/collections/dual-beam-wireless-fixture',
    image: '/products/dual-beam.png',
    imageFit: 'contain',
    imageScale: 0.55,
    heroStats: [
      { label: 'Runtime', value: '7', unit: 'hrs' },
      { label: 'Runtime (50%)', value: '18', unit: 'hrs' },
      { label: 'Kelvin', value: '2700', unit: 'K' },
      { label: 'Weight', value: '11.6', unit: 'oz' },
    ],
    features: [
      'Dual-direction light output',
      'Fully dimmable',
      '2700K warm white or Turtle Safe Amber',
      'ABS plastic body',
      'Optional customizable call button',
      'Mounts on umbrellas, tables, poles',
    ],
    specs: [
      {
        group: 'Optical',
        items: [
          { label: 'Color Temperature', value: '2700 K' },
          { label: 'Alternate', value: 'Turtle Safe Amber' },
          { label: 'CRI', value: '80 – 85+ (minimum)' },
          { label: 'Dimming', value: 'Fully dimmable' },
        ],
      },
      {
        group: 'Power & Battery',
        items: [
          { label: 'Runtime (Full)', value: '7 hours' },
          { label: 'Runtime (50%)', value: '18 hours' },
        ],
      },
      {
        group: 'Physical',
        items: [
          { label: 'Weight', value: '11.6 oz / 329 g' },
          { label: 'Dimensions', value: '2.5" W × 5.5" L' },
          { label: 'Body', value: 'ABS plastic' },
        ],
      },
      {
        group: 'Options',
        items: [
          { label: 'Call Button', value: 'Customizable, available' },
          { label: 'Mounts', value: 'Umbrella, table, pole, curve' },
        ],
      },
    ],
    runtime: [
      { brightness: '100%', hours: '7 h' },
      { brightness: '50%',  hours: '18 h' },
    ],
  },
];

export function getProduct(slug: string): Product | undefined {
  return PRODUCTS.find((p) => p.slug === slug);
}

export function getAllProducts(): Product[] {
  return [...PRODUCTS].sort((a, b) => a.order - b.order);
}
