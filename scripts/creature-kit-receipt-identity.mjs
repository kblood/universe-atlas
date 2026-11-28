const identityFields = Object.freeze(['name', 'version', 'commit', 'license']);

/** Require the standalone Animal Lab receipt, vendored Kit source pin, and
 * built runtime package to identify the same Creature Kit revision. */
export function creatureKitReceiptIdentity({labReceipt, vendorReceipt, packageReceipt}) {
  const records = [
    ['Animal Lab receipt', labReceipt?.kit],
    ['Creature Kit vendor pin', vendorReceipt?.kit],
    ['Creature Kit package', packageReceipt?.kit],
  ];
  for (const [label, identity] of records) {
    if (!identity || typeof identity !== 'object' || Array.isArray(identity)
      || identityFields.some(field => typeof identity[field] !== 'string' || !identity[field].trim())) {
      throw new Error(`${label} has an incomplete Creature Kit identity`);
    }
    if (identity.name !== 'creature-kit') throw new Error(`${label} does not identify creature-kit`);
    if (!/^[a-f0-9]{40}$/.test(identity.commit)) throw new Error(`${label} has an invalid Creature Kit commit`);
  }
  const [expected, ...others] = records.map(([, identity]) => identity);
  for (let index = 0; index < others.length; index++) {
    const [label] = records[index + 1];
    for (const field of identityFields) {
      if (others[index][field] !== expected[field]) {
        throw new Error(`${label} kit identity differs from the Animal Lab receipt (${field})`);
      }
    }
  }
  return Object.fromEntries(identityFields.map(field => [field, expected[field]]));
}
