// Bigger homes sell for less per m². In 71 groups of new homes sold on
// estates in Pembrokeshire from 2017 to 2026, a home twice the size went for
// about 14% less per m² than another on the same estate (a slope of -0.216,
// give or take 0.05). Floor areas are from energy certificates, prices from
// the Land Registry: see test-sites/SALE-PRICE-TEST.md.

const SLOPE = -0.216;
/** The usual size of those homes, which is where a council's one price per m² sits. */
export const USUAL_NEW_HOME_M2 = 88;

/** What a home's price per m² is, against that of one the size the price was worked out for. */
export const forItsSize = (m2: number, pricedAtM2: number) => (m2 / pricedAtM2) ** SLOPE;
