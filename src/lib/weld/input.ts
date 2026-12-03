export const weldInput = {
  weld: false,
  keyCloser: false,
  keyFarther: false,
  btnCloser: false,
  btnFarther: false,
  stop: false,
  /** Immediate arc step from a tap. Consumed by the sim. */
  nudge: 0,
};

export function arcCloser() {
  return weldInput.keyCloser || weldInput.btnCloser;
}

export function arcFarther() {
  return weldInput.keyFarther || weldInput.btnFarther;
}
