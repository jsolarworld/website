/**
 * What each category page says beyond its product list: the words people search, a short intro, a
 * buying guide and the common questions. Written 2026-12-07 for the SEO work (docs/SEO-PLAYBOOK.md).
 *
 * Rules: shop facts come only from CLAUDE.md / lib/site.ts (the owner's verified answers). Technical
 * guidance is general and hedged, because products differ. Warranty is stated only where the owner gave
 * it (the About page's table). Anything that quotes a price is computed from the database on the page,
 * never typed here, so it can never go stale.
 *
 * Order matters for inverters and lithium batteries: their first FAQ is the general form of the size page's
 * computed answer (watts per kVA, hours per kWh), so size pages leave it out.
 */

import { SITE } from "../site";

export interface QA {
  q: string;
  a: string;
}

export interface CategorySeo {
  /** The singular search phrase, lower case: "inverter". */
  one: string;
  /** The plural, lower case: "inverters". */
  many: string;
  intro: string;
  guide: { title: string; body: string }[];
  faqs: QA[];
  /** The owner's longest warranty for the category ("up to 2 years"), where he gave one. */
  warranty?: string;
  /** Part of a solar system: the quote tool is the next step, and we install it as part of a complete system. */
  systemPart?: boolean;
}

const USABLE_NOTE = "about 72% of a lithium battery's rating is usable once the reserve and the inverter's losses are allowed for";

export const CATEGORY_SEO: Record<string, CategorySeo> = {
  inverters: {
    one: "inverter",
    many: "inverters",
    intro:
      "Pure sine wave and hybrid inverters for homes, shops and offices. The prices below are our current shop prices in naira, with no VAT added, for collection in Alaba or delivery anywhere in Nigeria.",
    guide: [
      {
        title: "Size it by watts, not by the kVA in the name",
        body: "Add up the watts of everything you want to run at the same time and choose an inverter whose rated watts are at least a quarter above that. Many inverters deliver about 80% of their kVA figure as watts (a 5kVA gives about 4,000 W); some are rated at the full figure. Fridges, freezers, pumps and air conditioners draw several times their running power for a moment when they start, so leave room for that too.",
      },
      {
        title: "Hybrid or plain pure sine wave",
        body: "A hybrid inverter has a solar charge controller built in, so solar panels, NEPA and a generator can all charge the batteries. A plain pure sine wave inverter charges from NEPA or a generator and needs a separate charge controller before panels can be added.",
      },
      {
        title: "Match the battery voltage",
        body: "Small inverters usually run on 12 V or 24 V batteries, and most from about 5kVA up run on 48 V. The battery bank must match the inverter's voltage, and a lithium battery should be one the inverter can communicate with so it is charged correctly.",
      },
      {
        title: "Three-phase is for big sites",
        body: "Three-phase inverters are for buildings with a three-phase supply, such as large houses, offices and workshops. Most homes need a single-phase inverter.",
      },
    ],
    faqs: [
      {
        q: "What is the difference between kVA and watts on an inverter?",
        a: "kVA is the inverter's apparent power; watts are what it can actually run. Multiply the kVA by the power factor on the datasheet, often 0.8, to get the watts: a 10kVA inverter at 0.8 runs up to 8,000 W.",
      },
      {
        q: "What size inverter do I need for my house?",
        a: "It depends on what you run at the same time, not on the number of rooms. Our free solar quote tool adds up your appliances and recommends an inverter, battery and solar panels in about two minutes.",
      },
      {
        q: "Can an inverter run an air conditioner?",
        a: "Yes, if it is big enough. A 1 HP inverter air conditioner draws roughly 700 to 1,000 W while cooling, so choose an inverter with room for that on top of everything else, and enough battery for the hours you want it on. A non-inverter air conditioner pulls a large surge at start-up and needs a much bigger inverter.",
      },
    ],
    warranty: "up to 2 years",
    systemPart: true,
  },

  "lithium-batteries": {
    one: "lithium battery",
    many: "lithium batteries",
    intro:
      "Lithium iron phosphate (LiFePO4) inverter batteries: wall-mounted, stackable and standing. The prices below are our current shop prices in naira, with no VAT added.",
    guide: [
      {
        title: "Choose by kWh",
        body: "The kWh figure is how much energy the battery stores. Multiply the watts you run at night by the hours you need, then divide by about 0.72 to allow for the reserve kept in the battery and the inverter's losses: 500 W for 10 hours is 5,000 Wh, so a battery of about 7kWh.",
      },
      {
        title: "Match the voltage and the inverter",
        body: "A 48 V battery (often labelled 51.2 V) goes with a 48 V inverter. Check that the inverter supports the battery's communication (usually CAN or RS485) so it charges it correctly; our engineers confirm this before installation.",
      },
      {
        title: "Lithium or tubular",
        body: "Lithium costs more to buy, but lets you use most of its capacity, lasts many more charge cycles, needs no topping up and weighs far less. Tubular (lead-acid) batteries cost less at first, should only be half-emptied each night and wear out sooner.",
      },
      {
        title: "Wall, stack or standing",
        body: "Wall-mounted units save floor space, stackable modules let you add capacity later, and standing (cabinet) batteries hold the most in one unit.",
      },
    ],
    faqs: [
      {
        q: "How long will a lithium battery run my house?",
        a: `Divide the energy it can give by what you are running: ${USABLE_NOTE}. A 10kWh battery gives about 7.2 kWh, which is roughly 7 hours at 1,000 W or 24 hours at 300 W (fans, lights and a TV).`,
      },
      {
        q: "How many years does a lithium inverter battery last?",
        a: "LiFePO4 batteries are rated for thousands of charge cycles, several times more than lead-acid batteries, so with one charge a day they last many years. Each maker's cycle rating is on the battery's datasheet.",
      },
      {
        q: "Can I add more batteries later?",
        a: "Usually yes, with the same model: most lithium batteries can be joined in parallel up to a limit the maker sets. Mixing different brands, or old and new batteries, is not advised.",
      },
    ],
    warranty: "up to 5 years",
    systemPart: true,
  },

  "solar-street-lights": {
    one: "solar street light",
    many: "solar street lights",
    intro:
      "All-in-one and split solar street lights for estates, streets, compounds, schools and farms. They charge by day and come on at dusk, with no cable to the grid and no electricity bill.",
    guide: [
      {
        title: "Look past the watts on the box",
        body: "The wattage printed on many all-in-one lights is far above what their panel and battery can keep up all night. Compare the size of the solar panel and the battery: those decide how bright the light stays and for how long.",
      },
      {
        title: "All-in-one or split",
        body: "All-in-one lights carry the panel, lamp, battery and controller in one body and go up quickly. Split lights have a separate panel that can be turned to the sun, which suits shaded spots and brighter lamps.",
      },
      {
        title: "Sensors stretch the night",
        body: "Most models switch on at dusk by a light sensor, and many stay dim until a motion sensor sees someone, which keeps the battery going until morning.",
      },
      {
        title: "Plan the poles",
        body: "The height of the pole and the gap between lights decide how even the light is on the ground. Send us the length of the road or compound and we will suggest a layout.",
      },
    ],
    faqs: [
      {
        q: "How long do solar street lights stay on at night?",
        a: "A good light runs from dusk to dawn after a sunny day. After dull days it may dim earlier; models with a bigger panel and battery hold up better.",
      },
      {
        q: "Do solar street lights work in the rainy season?",
        a: "Yes, with less charge on cloudy days. If a light must stay bright through the rainy season, choose one with a larger panel and battery than the minimum.",
      },
      {
        q: "Do solar street lights need wiring?",
        a: "All-in-one lights need only a pole and a bracket, with no cable to the grid. Split lights need a short cable from the panel to the lamp.",
      },
    ],
    warranty: "up to 5 years",
  },

  "inverter-and-battery-sets": {
    one: "inverter and battery set",
    many: "inverter and battery sets",
    intro:
      "Inverters sold together with their batteries, including all-in-one units with the battery built in: one price for a pair made to work together.",
    guide: [
      {
        title: "Check both halves",
        body: "The inverter's kVA (and rated watts) says what it can run at once; the battery's kWh says for how long.",
      },
      {
        title: "Add panels to charge from the sun",
        body: "A set can charge from NEPA or a generator alone. To charge from the sun, add solar panels within the inverter's solar input limits; our quote tool and engineers size them.",
      },
      {
        title: "Room to grow",
        body: "Some sets take extra battery modules later. Ask before you buy if you expect to add appliances.",
      },
    ],
    faqs: [
      {
        q: "How long will the battery in an inverter and battery set last?",
        a: `Divide the battery's energy by what you run: ${USABLE_NOTE}, so a 15kWh battery runs 1,000 W for roughly 10 hours.`,
      },
      {
        q: "Is it better to buy the inverter and battery together?",
        a: "A set saves you matching the two yourself, and the pair is known to work together. Compare it with the same inverter and battery bought separately on our inverter and lithium battery price lists.",
      },
    ],
    systemPart: true,
  },

  "solar-pumps": {
    one: "solar water pump",
    many: "solar water pumps",
    intro:
      "Surface and submersible solar water pumps for boreholes, wells, farms and overhead tanks, running straight from solar panels with no fuel.",
    guide: [
      {
        title: "Surface or submersible",
        body: "Surface pumps lift water from shallow wells, tanks or rivers. Submersible pumps go down the borehole and push water up from depth.",
      },
      {
        title: "Head and flow",
        body: "Head is how high the pump can push water: from the water level in the borehole to the top of the tank. Choose a pump whose head comfortably covers that height, and whose flow fills your tank in the sunny hours.",
      },
      {
        title: "Panels",
        body: "A solar pump runs from its panels in daylight. Each pump needs a set amount of panel power, which we confirm with you.",
      },
    ],
    faqs: [
      {
        q: "Can a solar water pump work without a battery?",
        a: "Yes. Most solar pumps run directly from the panels while the sun is up and fill a tank, which stores the water for the evening and night.",
      },
      {
        q: "What size solar pump do I need for my borehole?",
        a: "It depends on the depth to the water, the height of the tank and how much water you use a day. Send us those three figures on WhatsApp and we will recommend a pump.",
      },
    ],
  },

  "charge-controllers": {
    one: "solar charge controller",
    many: "solar charge controllers",
    intro:
      "MPPT and PWM solar charge controllers, which sit between the solar panels and the batteries of an inverter that has no solar charger of its own.",
    guide: [
      {
        title: "MPPT or PWM",
        body: "MPPT controllers get noticeably more energy from the same panels and accept higher panel voltages. PWM controllers cost less and suit small systems.",
      },
      {
        title: "The amp rating",
        body: "The controller's amps must cover the panels' output at the battery voltage: panel watts divided by battery volts, plus a margin. 1,200 W of panels on a 24 V battery is 50 A, so a 60 A controller.",
      },
      {
        title: "The solar voltage limit",
        body: "Panels wired in series add their voltages. That total must stay under the controller's maximum solar input voltage, even on a cool morning when panel voltage is highest.",
      },
    ],
    faqs: [
      {
        q: "Do I need a charge controller with a hybrid inverter?",
        a: "No. A hybrid inverter has a solar charge controller inside. A separate one is needed only with an inverter that has no solar input.",
      },
      {
        q: "What size charge controller do I need?",
        a: "Divide the panels' total watts by the battery voltage and add a margin: 1,200 W of panels on a 24 V battery needs about 50 A, so a 60 A controller.",
      },
    ],
    systemPart: true,
  },

  stabilizers: {
    one: "voltage stabilizer",
    many: "voltage stabilizers",
    intro:
      "Voltage stabilizers that hold the supply steady when NEPA's voltage is too high or too low, protecting fridges, air conditioners, machines and whole buildings.",
    guide: [
      {
        title: "Size it above the load",
        body: "Choose a stabilizer rated comfortably above everything it supplies. One for a whole building is sized from the building's total load, not one appliance.",
      },
      {
        title: "Check the input range",
        body: "Look at the lowest and highest input voltage it can correct. Where the supply drops very low, a wide input range matters most.",
      },
      {
        title: "Single or three phase",
        body: "A three-phase supply needs a three-phase stabilizer; a single-phase one cannot protect all three lines.",
      },
      {
        title: "Servo or relay",
        body: "Servo stabilizers correct the voltage smoothly and precisely and suit large loads. Relay types correct it in steps and are common for smaller loads.",
      },
    ],
    faqs: [
      {
        q: "Do I need a stabilizer if I have an inverter?",
        a: "Appliances running on the inverter get a steady supply from it. A stabilizer protects what runs straight from NEPA, and helps where the supply is often too low or too high for the inverter's charger to accept.",
      },
      {
        q: "What kVA stabilizer do I need?",
        a: "Add up the load it will supply and choose a rating comfortably above it. Send us the list on WhatsApp and we will recommend one.",
      },
    ],
  },

  "solar-freezers": {
    one: "solar freezer",
    many: "solar freezers",
    intro: "DC solar freezers that run straight from solar panels and batteries, for homes, shops and drinks and fish sellers.",
    guide: [
      {
        title: "DC wastes less",
        body: "A DC freezer runs directly from a battery or panels, without an inverter in between, so less energy is lost on the way.",
      },
      {
        title: "Choose the litres for what you store",
        body: "A bigger freezer stores more but needs more panel and battery power to keep cold. Choose the size for what you store on a busy day.",
      },
      {
        title: "Ask what is included",
        body: "Some solar freezers are sold with panels and a battery, others as the freezer only. Ask us what the price covers.",
      },
    ],
    faqs: [
      {
        q: "Does a solar freezer work at night?",
        a: "Yes, from its battery and the cold it stored during the day. How long it holds depends on how often it is opened and on the battery size.",
      },
    ],
  },

  "solar-panels": {
    one: "solar panel",
    many: "solar panels",
    intro: "Monocrystalline solar panels for home and business solar systems. The prices below are our current shop prices in naira, with no VAT added.",
    guide: [
      {
        title: "How many panels",
        body: "Divide the solar watts your system needs by one panel's watts. Our quote tool works out the solar watts from your appliances and your state's sun hours.",
      },
      {
        title: "Match the inverter",
        body: "Panels are wired in strings, and a string's voltage must stay inside the inverter's or charge controller's solar input range. Our engineers plan the wiring.",
      },
      {
        title: "Bigger panels, fewer fittings",
        body: "High-watt panels (550 W and above) need fewer rails and connectors for the same power, but they are large and heavy: check the roof space.",
      },
    ],
    faqs: [
      {
        q: "How many solar panels do I need for a 5kVA inverter?",
        a: "It depends on how much energy you use in a day, not only on the inverter. As a rough guide, a home using 10 kWh a day in Lagos (about 4 hours of full sun) needs at least 3,100 W of panels, such as six 550 W panels. Our quote tool works it out for your appliances and state.",
      },
      {
        q: "How long do solar panels last?",
        a: "Good panels keep producing for 25 years or more, losing a little output each year. Our warranty on solar panels is up to 25 years.",
      },
      {
        q: "Monocrystalline or polycrystalline?",
        a: "Monocrystalline panels give more watts from the same roof space and are now the usual choice; polycrystalline is the older technology.",
      },
    ],
    warranty: "up to 25 years",
    systemPart: true,
  },

  "inverter-air-conditioners": {
    one: "inverter air conditioner",
    many: "inverter air conditioners",
    intro:
      "Inverter air conditioners slow down instead of switching off and on, so they use less power and start gently: the right kind to run on solar or an inverter.",
    guide: [
      {
        title: "Choose the HP for the room",
        body: "1 HP usually suits a bedroom, 1.5 HP a large bedroom or a small sitting room, and 2 HP and above bigger rooms. Sun on the walls, the number of people and the ceiling height all add to it.",
      },
      {
        title: "Why the inverter type suits solar",
        body: "A non-inverter air conditioner pulls a heavy surge every time its compressor starts. An inverter air conditioner starts softly and then runs at low power, so a smaller inverter and battery can carry it.",
      },
    ],
    faqs: [
      {
        q: "Can I run an inverter air conditioner on solar?",
        a: "Yes, with a system sized for it. A 1 HP inverter air conditioner draws roughly 700 to 1,000 W while cooling: add it to your other appliances in our quote tool to see the inverter, battery and panels it needs.",
      },
    ],
  },

  "solar-water-heaters": {
    one: "solar water heater",
    many: "solar water heaters",
    intro: "Solar water heaters warm water with the sun's heat instead of electricity, for homes, hotels and hostels.",
    guide: [
      {
        title: "Size it by the people",
        body: "Choose the tank by how many people use hot water each day. Tell us the household size and we will suggest a size.",
      },
      {
        title: "Check the roof",
        body: "The tank and collector sit on the roof facing the sun. A full tank is heavy, so check that the roof can carry it.",
      },
    ],
    faqs: [
      {
        q: "Does a solar water heater work on cloudy days?",
        a: "It heats less on dull days, and the insulated tank keeps water warm from one sunny day to the next.",
      },
    ],
  },

  "drycell-batteries": {
    one: "dry cell inverter battery",
    many: "dry cell inverter batteries",
    intro: "Sealed, maintenance-free (dry cell) batteries for inverters: no acid to top up and no fumes.",
    guide: [
      {
        title: "Volts and amp-hours",
        body: "Inverter batteries are usually 12 V: two in series for a 24 V inverter, four for 48 V. Volts times amp-hours gives the energy stored: 12 V x 200 Ah = 2.4 kWh.",
      },
      {
        title: "Half-empty is the limit",
        body: "Lead-acid batteries, dry cell included, last longest when only about half their capacity is used each night.",
      },
    ],
    faqs: [
      {
        q: "Dry cell, tubular or lithium?",
        a: "Dry cell batteries need no maintenance. Tubular batteries need topping up with distilled water but usually last more cycles. Lithium costs more and outlasts both.",
      },
    ],
    systemPart: true,
  },

  accessories: {
    one: "solar accessory",
    many: "solar accessories and protection devices",
    intro: "Surge protectors, breakers, changeovers and the other protection that keeps a solar system, and the house, safe.",
    guide: [
      {
        title: "Why protection matters",
        body: "DC breakers isolate the panels and batteries, surge protectors guard against lightning surges, and a changeover switches safely between NEPA, generator and inverter.",
      },
    ],
    faqs: [
      {
        q: "What accessories does a solar installation need?",
        a: "Usually a surge protector, DC and AC breakers, a changeover, solar cable, battery cables, MC4 connectors, a panel mounting kit and an earthing kit. The exact pieces and quantities are confirmed after a site visit.",
      },
    ],
    systemPart: true,
  },

  "tubular-batteries": {
    one: "tubular battery",
    many: "tubular batteries",
    intro: "Tubular lead-acid inverter batteries: lower cost to buy, made for daily charging and discharging.",
    guide: [
      {
        title: "Half-empty is the limit",
        body: "Tubular batteries last longest when only about half their capacity is used each night, and they need topping up with distilled water.",
      },
    ],
    faqs: [
      {
        q: "Tubular or lithium?",
        a: "Tubular batteries cost less to buy. Lithium lets you use most of its capacity, lasts many more cycles and needs no maintenance.",
      },
    ],
    warranty: "up to 2 years",
    systemPart: true,
  },

  "solar-packages": {
    one: "complete solar system",
    many: "complete solar systems",
    intro: "Complete solar systems: inverter, batteries and panels chosen to work together.",
    guide: [],
    faqs: [],
    systemPart: true,
  },

  "cables-and-components": {
    one: "solar cable",
    many: "solar cables and components",
    intro: "Solar cable, battery cables, connectors and the other parts that join a solar system together.",
    guide: [],
    faqs: [],
    systemPart: true,
  },
};

/** The category's SEO words and copy; a new category without an entry still gets sensible words from its name. */
export function categorySeo(slug: string, name: string): CategorySeo {
  return CATEGORY_SEO[slug] ?? { one: name.toLowerCase(), many: name.toLowerCase(), intro: "", guide: [], faqs: [] };
}

const SMALL = new Set(["and", "or", "of", "in", "for", "with", "the", "a", "an"]);

/** "inverter" -> "Inverter"; "inverter and battery set" -> "Inverter and Battery Set" (for titles). */
export const titleCase = (s: string) =>
  s
    .split(" ")
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");

/** "inverter" -> "Inverter" (for headings). */
export const sentenceCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Questions every category answers the same way, from the owner's verified facts. */
export const SHOP_FAQS: QA[] = [
  {
    q: "Do you deliver outside Lagos?",
    a: `Yes, to all 36 states. Transport is paid by the buyer, and we agree the cost with you on WhatsApp before anything is sent. You can also collect from our shop at ${SITE.address}.`,
  },
  {
    q: "Are your prices fixed?",
    a: "The prices on this page are our current prices in naira, with no VAT added. A price is locked once your payment is confirmed; before that it can change with the exchange rate.",
  },
];
