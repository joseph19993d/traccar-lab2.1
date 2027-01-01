import React, { useState } from 'react';
import {
  VEHICLE_ICON_LIST,
  VehicleIconCategory,
  VehicleIconKey,
  renderVehicleIconSvg,
} from '../vehicleIcons';

interface Props {
  value: VehicleIconKey;
  onChange: (key: VehicleIconKey) => void;
  previewColor?: string | null;
}

type CategoryTab = 'all' | VehicleIconCategory;

const MOTO_COUNT = VEHICLE_ICON_LIST.filter((i) => i.category === 'moto').length;
const CAR_COUNT = VEHICLE_ICON_LIST.filter((i) => i.category === 'car').length;
const OTHER_COUNT = VEHICLE_ICON_LIST.filter((i) => i.category === 'other').length;

const TABS: Array<{ key: CategoryTab; label: string }> = [
  { key: 'all', label: `Todos (${VEHICLE_ICON_LIST.length})` },
  { key: 'moto', label: `Motos (${MOTO_COUNT})` },
  { key: 'car', label: `Carros y Carga (${CAR_COUNT})` },
  { key: 'other', label: `Otros (${OTHER_COUNT})` },
];

export const VehicleIconPicker: React.FC<Props> = ({ value, onChange, previewColor }) => {
  const [tab, setTab] = useState<CategoryTab>('all');

  const visibleItems =
    tab === 'all' ? VEHICLE_ICON_LIST : VEHICLE_ICON_LIST.filter((i) => i.category === tab);

  return (
    <div className="icon-picker-wrap">
      <div className="icon-picker-tabs" role="tablist" aria-label="Categoría de vehículo">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={`icon-picker-tab ${tab === t.key ? 'active' : ''}`}
            onClick={() => setTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="icon-picker-grid">
        {visibleItems.map((item) => {
          const active = value === item.key;
          const glowColor = previewColor || item.defaultPaint;
          return (
            <button
              key={item.key}
              type="button"
              className={`icon-picker-btn ${active ? 'active' : ''}`}
              onClick={() => onChange(item.key)}
              title={`${item.label} — ${item.subtitle}`}
            >
              {active && <span className="ip-active-dot" aria-hidden="true" />}
              <div
                className="ip-stage"
                style={{
                  background: `radial-gradient(circle at 50% 62%, ${glowColor}38 0%, rgba(15, 23, 42, 0.92) 72%)`,
                }}
              >
                <span
                  className="icon-svg-inline"
                  dangerouslySetInnerHTML={{
                    __html: renderVehicleIconSvg(item.key, 56, previewColor),
                  }}
                />
              </div>
              <strong className="ip-title">{item.label}</strong>
              <small className="ip-sub">{item.subtitle}</small>
            </button>
          );
        })}
      </div>
    </div>
  );
};
