'use strict';
const rm = (v) => {
  const n = Number(v);
  return Number.isInteger(n) ? `RM ${n}` : `RM ${n.toFixed(2)}`;
};
const rm2 = (v) => `RM ${Number(v).toFixed(2)}`;
module.exports = { rm, rm2 };
