'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadComboCore() {
  const file = path.join(__dirname, '..', 'google-apps-script', 'ComboCore.gs');
  const source = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: file });
  return sandbox;
}

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function orderFixtures(core) {
  const menu = [
    { id: 'M01', name: 'Chicken Rice Karaage', price: 22000, hpp: 9558 },
    { id: 'M07', name: 'Peach tea jelly', price: 10000, hpp: 4339 },
    { id: 'M08', name: 'Strawberry tea jelly', price: 10000, hpp: 4559 },
    { id: 'M18', name: 'Milk Chocolate', price: 10000, hpp: 4387 }
  ];
  const comboRows = [['C01', 'Chicken Rice Combo', 30000, true, 'Combo']];
  const detailRows = [
    ['C01', 'main', 'Makanan', 'Wajib', 'M01', 1, 1, 1, 1],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M07', 1, 1, 1, 2],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M08', 1, 1, 1, 3],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M18', 1, 1, 1, 4]
  ];
  return {
    menu,
    catalog: core.buildComboCatalog_(comboRows, detailRows, menu)
  };
}

test('buildComboCatalog_ resolves required items and one-of choices by menu ID', () => {
  const core = loadComboCore();
  const menu = [
    { id: 'M01', name: 'Chicken Rice Karaage', price: 22000, hpp: 9558 },
    { id: 'M07', name: 'Peach tea jelly', price: 10000, hpp: 4339 },
    { id: 'M08', name: 'Strawberry tea jelly', price: 10000, hpp: 4559 },
    { id: 'M18', name: 'Milk Chocolate', price: 10000, hpp: 4387 }
  ];
  const combos = [['C01', 'Chicken Rice Combo', 30000, true, 'Combo']];
  const details = [
    ['C01', 'main', 'Makanan', 'Wajib', 'M01', 1, 1, 1, 1],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M07', 1, 1, 1, 2],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M08', 1, 1, 1, 3],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M18', 1, 1, 1, 4]
  ];

  assert.equal(typeof core.buildComboCatalog_, 'function');
  assert.deepEqual(toPlain(core.buildComboCatalog_(combos, details, menu)), [{
    id: 'C01',
    name: 'Chicken Rice Combo',
    price: 30000,
    category: 'Combo',
    groups: [
      {
        id: 'main',
        name: 'Makanan',
        type: 'required',
        min: 1,
        max: 1,
        options: [{ id: 'M01', name: 'Chicken Rice Karaage', qty: 1 }]
      },
      {
        id: 'drink',
        name: 'Pilih minuman',
        type: 'choice',
        min: 1,
        max: 1,
        options: [
          { id: 'M07', name: 'Peach tea jelly', qty: 1 },
          { id: 'M08', name: 'Strawberry tea jelly', qty: 1 },
          { id: 'M18', name: 'Milk Chocolate', qty: 1 }
        ]
      }
    ]
  }]);
});

test('buildComboCatalog_ ignores inactive combos together with their details', () => {
  const core = loadComboCore();
  const menu = [{ id: 'M01', name: 'Chicken Rice Karaage', price: 22000, hpp: 9558 }];
  const combos = [['C01', 'Chicken Rice Combo', 30000, false, 'Combo']];
  const details = [['C01', 'main', 'Makanan', 'Wajib', 'M01', 1, 1, 1, 1]];

  assert.deepEqual(toPlain(core.buildComboCatalog_(combos, details, menu)), []);
});

test('buildComboCatalog_ rejects invalid catalog relationships with actionable IDs', () => {
  const core = loadComboCore();
  const baseMenu = [
    { id: 'M01', name: 'Chicken Rice Karaage', price: 22000, hpp: 9558 },
    { id: 'M08', name: 'Strawberry tea jelly', price: 10000, hpp: 4559 }
  ];
  const baseCombos = [['C01', 'Chicken Rice Combo', 30000, true, 'Combo']];
  const baseDetails = [
    ['C01', 'main', 'Makanan', 'Wajib', 'M01', 1, 1, 1, 1],
    ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M08', 1, 1, 1, 2]
  ];
  const cases = [
    {
      name: 'duplicate menu',
      menu: [...baseMenu, { ...baseMenu[0] }],
      combos: baseCombos,
      details: baseDetails,
      error: /ID Menu duplikat: M01/
    },
    {
      name: 'duplicate combo',
      menu: baseMenu,
      combos: [...baseCombos, [...baseCombos[0]]],
      details: baseDetails,
      error: /ID Combo duplikat: C01/
    },
    {
      name: 'missing menu reference',
      menu: baseMenu,
      combos: baseCombos,
      details: [['C01', 'main', 'Makanan', 'Wajib', 'M99', 1, 1, 1, 1]],
      error: /Detail Combo tidak valid: C01\/main\/M99/
    },
    {
      name: 'unknown combo reference',
      menu: baseMenu,
      combos: baseCombos,
      details: [['C99', 'main', 'Makanan', 'Wajib', 'M01', 1, 1, 1, 1]],
      error: /Detail Combo tidak memiliki Combo aktif: C99/
    },
    {
      name: 'unsupported group type',
      menu: baseMenu,
      combos: baseCombos,
      details: [['C01', 'main', 'Makanan', 'Bonus', 'M01', 1, 1, 1, 1]],
      error: /Detail Combo tidak valid: C01\/main\/M01/
    },
    {
      name: 'invalid group bounds',
      menu: baseMenu,
      combos: baseCombos,
      details: [['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M08', 1, 2, 1, 1]],
      error: /Batas grup Combo tidak valid: C01\/drink/
    },
    {
      name: 'inconsistent group definition',
      menu: baseMenu,
      combos: baseCombos,
      details: [
        ['C01', 'drink', 'Pilih minuman', 'Pilihan', 'M01', 1, 1, 1, 1],
        ['C01', 'drink', 'Pilih satu minuman', 'Pilihan', 'M08', 1, 1, 1, 2]
      ],
      error: /Definisi grup Combo tidak konsisten: C01\/drink/
    },
    {
      name: 'duplicate option',
      menu: baseMenu,
      combos: baseCombos,
      details: [baseDetails[0], baseDetails[0]],
      error: /Pilihan Combo duplikat: C01\/main\/M01/
    },
    {
      name: 'combo without detail',
      menu: baseMenu,
      combos: baseCombos,
      details: [],
      error: /Combo tidak memiliki detail: C01/
    }
  ];

  for (const fixture of cases) {
    assert.throws(
      () => core.buildComboCatalog_(fixture.combos, fixture.details, fixture.menu),
      fixture.error,
      fixture.name
    );
  }
});

test('expandOrderItems_ prices revenue on sale lines and HPP on actual components', () => {
  const core = loadComboCore();
  const { menu, catalog } = orderFixtures(core);
  let next = 0;

  assert.equal(typeof core.expandOrderItems_, 'function');
  const result = core.expandOrderItems_([
    { type: 'standalone', id: 'M07', qty: 2, price: 1, hpp: 1 },
    {
      type: 'combo',
      comboId: 'C01',
      qty: 1,
      price: 1,
      hpp: 1,
      selections: { drink: ['M08'] }
    }
  ], menu, catalog, () => `LINE-${++next}`);

  assert.equal(result.total, 50000);
  assert.equal(result.itemCount, 3);
  assert.equal(result.totalHpp, 22795);
  assert.deepEqual(toPlain(result.lines.map((line) => ({
    lineId: line.lineId,
    type: line.type,
    id: line.id,
    parentLineId: line.parentLineId,
    comboId: line.comboId,
    price: line.price,
    qty: line.qty,
    subtotal: line.subtotal,
    hppUnit: line.hppUnit,
    hppSubtotal: line.hppSubtotal
  }))), [
    {
      lineId: 'LINE-1', type: 'standalone', id: 'M07', parentLineId: '', comboId: '',
      price: 10000, qty: 2, subtotal: 20000, hppUnit: 4339, hppSubtotal: 8678
    },
    {
      lineId: 'LINE-2', type: 'combo_parent', id: 'C01', parentLineId: '', comboId: 'C01',
      price: 30000, qty: 1, subtotal: 30000, hppUnit: 0, hppSubtotal: 0
    },
    {
      lineId: 'LINE-3', type: 'combo_child', id: 'M01', parentLineId: 'LINE-2', comboId: 'C01',
      price: 0, qty: 1, subtotal: 0, hppUnit: 9558, hppSubtotal: 9558
    },
    {
      lineId: 'LINE-4', type: 'combo_child', id: 'M08', parentLineId: 'LINE-2', comboId: 'C01',
      price: 0, qty: 1, subtotal: 0, hppUnit: 4559, hppSubtotal: 4559
    }
  ]);
});

test('expandOrderItems_ rejects invalid quantities, choices, HPP, and line types', () => {
  const core = loadComboCore();
  const { menu, catalog } = orderFixtures(core);
  const run = (items, sourceMenu = menu) => core.expandOrderItems_(
    items,
    sourceMenu,
    catalog,
    (() => {
      let next = 0;
      return () => `LINE-${++next}`;
    })()
  );

  assert.throws(
    () => run([{ type: 'combo', comboId: 'C99', qty: 1, selections: {} }]),
    /Combo tidak ditemukan: C99/
  );
  assert.throws(
    () => run([{ type: 'combo', comboId: 'C01', qty: 1, selections: {} }]),
    /Pilihan Combo tidak lengkap: C01\/drink/
  );
  assert.throws(
    () => run([{
      type: 'combo', comboId: 'C01', qty: 1,
      selections: { drink: ['M07', 'M08'] }
    }]),
    /Pilihan Combo tidak lengkap: C01\/drink/
  );
  assert.throws(
    () => run([{
      type: 'combo', comboId: 'C01', qty: 1,
      selections: { drink: ['M99'] }
    }]),
    /Pilihan Combo tidak valid: C01\/drink\/M99/
  );
  assert.throws(
    () => run([{ type: 'standalone', id: 'M07', qty: 1.5 }]),
    /Qty pesanan tidak valid/
  );
  assert.throws(
    () => run(
      [{ type: 'standalone', id: 'M07', qty: 1 }],
      menu.map((item) => item.id === 'M07' ? { ...item, hpp: '' } : item)
    ),
    /HPP Menu tidak valid: M07/
  );
  assert.throws(
    () => run([{
      type: 'bonus', comboId: 'C01', qty: 1,
      selections: { drink: ['M08'] }
    }]),
    /Jenis item tidak valid: bonus/
  );
});

test('nestOrderLines_ reconstructs combo parents and keeps legacy rows standalone', () => {
  const core = loadComboCore();
  const { menu, catalog } = orderFixtures(core);
  let next = 0;
  const expanded = core.expandOrderItems_([{
    type: 'combo', comboId: 'C01', qty: 1, selections: { drink: ['M08'] }
  }], menu, catalog, () => `LINE-${++next}`);
  const legacy = {
    id: 'M07', name: 'Peach tea jelly', price: 10000, qty: 2, subtotal: 20000
  };

  assert.equal(typeof core.nestOrderLines_, 'function');
  assert.deepEqual(toPlain(core.nestOrderLines_([legacy, ...expanded.lines])), [
    {
      lineId: '', type: 'standalone', parentLineId: '', comboId: '',
      id: 'M07', name: 'Peach tea jelly', price: 10000, qty: 2, subtotal: 20000,
      hppUnit: 0, hppSubtotal: 0, hpp: 0
    },
    {
      lineId: 'LINE-1', type: 'combo', parentLineId: '', comboId: 'C01',
      id: 'C01', name: 'Chicken Rice Combo', price: 30000, qty: 1, subtotal: 30000,
      hppUnit: 0, hppSubtotal: 0, hpp: 14117,
      components: [
        {
          lineId: 'LINE-2', type: 'combo_child', parentLineId: 'LINE-1', comboId: 'C01',
          id: 'M01', name: 'Chicken Rice Karaage', price: 0, qty: 1, subtotal: 0,
          hppUnit: 9558, hppSubtotal: 9558, hpp: 9558
        },
        {
          lineId: 'LINE-3', type: 'combo_child', parentLineId: 'LINE-1', comboId: 'C01',
          id: 'M08', name: 'Strawberry tea jelly', price: 0, qty: 1, subtotal: 0,
          hppUnit: 4559, hppSubtotal: 4559, hpp: 4559
        }
      ]
    }
  ]);
});

test('nestOrderLines_ rejects an orphan combo child instead of hiding transaction data', () => {
  const core = loadComboCore();

  assert.throws(() => core.nestOrderLines_([{
    lineId: 'LINE-2', type: 'combo_child', parentLineId: 'LINE-MISSING', comboId: 'C01',
    id: 'M08', name: 'Strawberry tea jelly', price: 0, qty: 1, subtotal: 0,
    hppUnit: 4559, hppSubtotal: 4559
  }]), /Parent Combo tidak ditemukan: LINE-MISSING/);
});
