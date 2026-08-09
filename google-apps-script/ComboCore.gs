'use strict';

function buildComboCatalog_(comboRows, detailRows, menuList) {
  var menuMap = {};
  var comboMap = {};
  var knownComboIds = {};
  var combos = [];

  menuList.forEach(function(menu) {
    if (menuMap[menu.id]) {
      throw new Error('ID Menu duplikat: ' + menu.id);
    }
    menuMap[menu.id] = menu;
  });

  comboRows.forEach(function(row) {
    var rawId = String(row[0] || '').trim();
    var active = row[3] === true || String(row[3]).toUpperCase() === 'TRUE';

    if (rawId) {
      knownComboIds[rawId] = true;
    }

    if (!active) {
      return;
    }

    var id = rawId;
    var name = String(row[1] || '').trim();
    var price = Number(row[2]);

    if (!id || !name || !Number.isFinite(price) || price < 0) {
      throw new Error('Data Combo tidak valid: ' + id);
    }

    if (comboMap[id]) {
      throw new Error('ID Combo duplikat: ' + id);
    }

    var combo = {
      id: id,
      name: name,
      price: price,
      category: String(row[4] || 'Combo').trim() || 'Combo',
      groups: [],
      _groups: {}
    };

    comboMap[id] = combo;
    combos.push(combo);
  });

  detailRows.forEach(function(row) {
    var comboId = String(row[0] || '').trim();
    var combo = comboMap[comboId];

    if (!combo) {
      if (knownComboIds[comboId]) {
        return;
      }
      throw new Error('Detail Combo tidak memiliki Combo aktif: ' + comboId);
    }

    var groupId = String(row[1] || '').trim();
    var groupName = String(row[2] || '').trim();
    var rawType = String(row[3] || '').trim();
    var type = rawType === 'Wajib'
      ? 'required'
      : rawType === 'Pilihan'
        ? 'choice'
        : '';
    var menuId = String(row[4] || '').trim();
    var qty = Number(row[5]);
    var min = Number(row[6]);
    var max = Number(row[7]);
    var order = Number(row[8]);
    var menu = menuMap[menuId];

    if (!groupId || !groupName || !type || !menu) {
      throw new Error(
        'Detail Combo tidak valid: ' + comboId + '/' + groupId + '/' + menuId
      );
    }

    if (
      !Number.isInteger(qty) ||
      qty < 1 ||
      !Number.isInteger(min) ||
      !Number.isInteger(max) ||
      min < 0 ||
      max < min ||
      max < 1
    ) {
      throw new Error('Batas grup Combo tidak valid: ' + comboId + '/' + groupId);
    }

    var group = combo._groups[groupId];

    if (!group) {
      group = {
        id: groupId,
        name: groupName,
        type: type,
        min: min,
        max: max,
        options: [],
        _order: Number.isFinite(order) ? order : 0,
        _optionIds: {}
      };
      combo._groups[groupId] = group;
      combo.groups.push(group);
    } else if (
      group.name !== groupName ||
      group.type !== type ||
      group.min !== min ||
      group.max !== max
    ) {
      throw new Error('Definisi grup Combo tidak konsisten: ' + comboId + '/' + groupId);
    }

    if (group._optionIds[menuId]) {
      throw new Error(
        'Pilihan Combo duplikat: ' + comboId + '/' + groupId + '/' + menuId
      );
    }

    group._optionIds[menuId] = true;
    group.options.push({
      id: menu.id,
      name: menu.name,
      qty: qty,
      _order: Number.isFinite(order) ? order : 0
    });
  });

  combos.forEach(function(combo) {
    if (!combo.groups.length) {
      throw new Error('Combo tidak memiliki detail: ' + combo.id);
    }

    combo.groups.sort(function(a, b) {
      return a._order - b._order;
    });

    combo.groups.forEach(function(group) {
      group.options.sort(function(a, b) {
        return a._order - b._order;
      });
      group.options.forEach(function(option) {
        delete option._order;
      });
      delete group._order;
      delete group._optionIds;
    });

    delete combo._groups;
  });

  return combos;
}

function expandOrderItems_(payloadItems, menuList, comboList, idFactory) {
  var menuMap = {};
  var comboMap = {};
  var lines = [];
  var total = 0;
  var itemCount = 0;
  var totalHpp = 0;

  menuList.forEach(function(menu) {
    menuMap[menu.id] = menu;
  });

  comboList.forEach(function(combo) {
    comboMap[combo.id] = combo;
  });

  payloadItems.forEach(function(item) {
    var qty = Number(item.qty);

    if (!Number.isInteger(qty) || qty < 1) {
      throw new Error('Qty pesanan tidak valid.');
    }

    itemCount += qty;

    if (!item.type || item.type === 'standalone') {
      var menu = menuMap[String(item.id || '')];

      if (!menu) {
        throw new Error('Menu tidak ditemukan: ' + item.id);
      }

      var hpp = Number(menu.hpp);

      if (menu.hpp === '' || menu.hpp == null || !Number.isFinite(hpp) || hpp < 0) {
        throw new Error('HPP Menu tidak valid: ' + menu.id);
      }

      var subtotal = Number(menu.price) * qty;
      var hppSubtotal = hpp * qty;

      lines.push({
        lineId: idFactory(),
        type: 'standalone',
        parentLineId: '',
        comboId: '',
        id: menu.id,
        name: menu.name,
        price: Number(menu.price),
        qty: qty,
        subtotal: subtotal,
        hppUnit: hpp,
        hppSubtotal: hppSubtotal
      });
      total += subtotal;
      totalHpp += hppSubtotal;
      return;
    }

    if (item.type !== 'combo') {
      throw new Error('Jenis item tidak valid: ' + item.type);
    }

    var combo = comboMap[String(item.comboId || '')];

    if (!combo) {
      throw new Error('Combo tidak ditemukan: ' + item.comboId);
    }

    var parentLineId = idFactory();
    var comboSubtotal = Number(combo.price) * qty;

    lines.push({
      lineId: parentLineId,
      type: 'combo_parent',
      parentLineId: '',
      comboId: combo.id,
      id: combo.id,
      name: combo.name,
      price: Number(combo.price),
      qty: qty,
      subtotal: comboSubtotal,
      hppUnit: 0,
      hppSubtotal: 0
    });
    total += comboSubtotal;

    combo.groups.forEach(function(group) {
      var selectedIds = group.type === 'required'
        ? group.options.map(function(option) { return option.id; })
        : Array.isArray(item.selections && item.selections[group.id])
          ? item.selections[group.id]
          : [];

      if (selectedIds.length < group.min || selectedIds.length > group.max) {
        throw new Error('Pilihan Combo tidak lengkap: ' + combo.id + '/' + group.id);
      }

      selectedIds.forEach(function(selectedId) {
        var option = group.options.find(function(candidate) {
          return candidate.id === selectedId;
        });

        if (!option) {
          throw new Error('Pilihan Combo tidak valid: ' + combo.id + '/' + group.id + '/' + selectedId);
        }

        var component = menuMap[option.id];
        var componentHpp = Number(component.hpp);

        if (
          component.hpp === '' ||
          component.hpp == null ||
          !Number.isFinite(componentHpp) ||
          componentHpp < 0
        ) {
          throw new Error('HPP Menu tidak valid: ' + component.id);
        }

        var componentQty = Number(option.qty) * qty;
        var componentHppSubtotal = componentHpp * componentQty;

        lines.push({
          lineId: idFactory(),
          type: 'combo_child',
          parentLineId: parentLineId,
          comboId: combo.id,
          id: component.id,
          name: component.name,
          price: 0,
          qty: componentQty,
          subtotal: 0,
          hppUnit: componentHpp,
          hppSubtotal: componentHppSubtotal
        });
        totalHpp += componentHppSubtotal;
      });
    });
  });

  return {
    lines: lines,
    total: total,
    itemCount: itemCount,
    totalHpp: totalHpp
  };
}

function nestOrderLines_(storedLines) {
  var topLevel = [];
  var parentMap = {};
  var normalized = storedLines.map(function(line) {
    var type = String(line.type || 'standalone');
    return {
      lineId: String(line.lineId || ''),
      type: type,
      parentLineId: String(line.parentLineId || ''),
      comboId: String(line.comboId || ''),
      id: String(line.id || ''),
      name: String(line.name || ''),
      price: Number(line.price) || 0,
      qty: Number(line.qty) || 0,
      subtotal: Number(line.subtotal) || 0,
      hppUnit: Number(line.hppUnit) || 0,
      hppSubtotal: Number(line.hppSubtotal) || 0,
      hpp: Number(line.hppSubtotal) || 0
    };
  });

  normalized.forEach(function(line) {
    if (line.type === 'combo_child') {
      return;
    }

    if (line.type === 'combo_parent') {
      line.type = 'combo';
      line.components = [];
      line.hpp = 0;
      parentMap[line.lineId] = line;
    } else {
      line.type = 'standalone';
    }

    topLevel.push(line);
  });

  normalized.forEach(function(line) {
    if (line.type !== 'combo_child') {
      return;
    }

    var parent = parentMap[line.parentLineId];

    if (!parent) {
      throw new Error('Parent Combo tidak ditemukan: ' + line.parentLineId);
    }

    parent.components.push(line);
    parent.hpp += line.hppSubtotal;
  });

  return topLevel;
}
