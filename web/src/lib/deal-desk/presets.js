// Three illustrative operators for discovery workshops. They are not real companies and their inputs are
// starting assumptions to replace with the customer's own numbers in the first session.

const ksaCaptive = {
  // Saudi share of drivers, and pay. The Saudi salary sits above the SAR 4,000 Nitaqat full-count floor
  // (constraints.js, "nitaqat-wage"); on-costs are employer social insurance (constraints.js, "gosi").
  nationalShare: 0.3, nationalMonthly: 5500, nationalOnCost: 0.1175,
  expatMonthly: 3800, expatOnCost: 0.02,
  ordersPerHour: 2.2, shiftHours: 9, workDaysMonth: 26,
  vehicleMonthly: 2100, spareVehicles: 0.1, fuelPerKm: 0.26, dispatchPerOrder: 1.0,
  hiringCost: 6000, vehicleSetup: 3500,
};

const failureDefaults = {
  rate: 0.04, codShare: 0.15, codRefusal: 0.05,
  contacts: 1.4, costPerContact: 12, writeOffShare: 0.25, goodsCostShare: 0.7,
  churnProbability: 0.08, customerMarginYear: 900,
};

const seasonDefaults = { ramadanDays: 30, ramadanVolume: 1.12, summerDays: 93, banHours: [12, 13, 14], riderShare: 0 };

export const PRESETS = [
  {
    id: 'grocery-riyadh',
    label: 'Grocery chain, 150 stores, Riyadh',
    op: {
      currency: 'SAR', carriers: 2, stores: 150, ordersPerStoreDay: 120, days: 360, basket: 220, kmPerOrder: 7,
      thirdParty: { pricePerOrder: 19 },
      captive: { ...ksaCaptive },
      mix: { current: 0.4, proposed: 0.7 },
      failure: { ...failureDefaults },
      routing: { kmReduction: 0.1, productivityGain: 0.08, setupCost: 900000, perStoreYear: 6000 },
      season: { ...seasonDefaults },
    },
  },
  {
    id: 'qcommerce-jeddah',
    label: 'Quick commerce, 40 dark stores, Jeddah',
    op: {
      currency: 'SAR', carriers: 2, stores: 40, ordersPerStoreDay: 420, days: 360, basket: 85, kmPerOrder: 3.5,
      thirdParty: { pricePerOrder: 14 },
      captive: { ...ksaCaptive, nationalShare: 0.25, ordersPerHour: 3.2, vehicleMonthly: 950, fuelPerKm: 0.1, dispatchPerOrder: 0.8, vehicleSetup: 1500 },
      mix: { current: 0.6, proposed: 0.9 },
      failure: { ...failureDefaults, rate: 0.025, codShare: 0.1, churnProbability: 0.06, customerMarginYear: 600 },
      routing: { kmReduction: 0.06, productivityGain: 0.05, setupCost: 600000, perStoreYear: 9000 },
      season: { ...seasonDefaults, ramadanVolume: 1.2, riderShare: 0.6 },
    },
  },
  {
    id: 'retail-dubai',
    label: 'Retailer on three carriers, Dubai',
    op: {
      currency: 'AED', carriers: 3, stores: 25, ordersPerStoreDay: 200, days: 360, basket: 350, kmPerOrder: 12,
      thirdParty: { pricePerOrder: 22 },
      // UAE: no Nitaqat; expatriate drivers carry no state pension contribution, so on-costs are set to zero.
      captive: { ...ksaCaptive, nationalShare: 0, nationalOnCost: 0, expatMonthly: 4200, expatOnCost: 0, ordersPerHour: 1.6, vehicleMonthly: 2400, fuelPerKm: 0.3 },
      mix: { current: 0.2, proposed: 0.5 },
      failure: { ...failureDefaults, rate: 0.05, codShare: 0.12, customerMarginYear: 1100 },
      routing: { kmReduction: 0.12, productivityGain: 0.1, setupCost: 500000, perStoreYear: 7000 },
      season: { ...seasonDefaults, ramadanVolume: 1.08 },
    },
  },
];

export const presetOp = (id) => structuredClone((PRESETS.find((p) => p.id === id) ?? PRESETS[0]).op);
