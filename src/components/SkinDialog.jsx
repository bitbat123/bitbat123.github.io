import React from 'react';
import { SKINS } from '../skins.js';

/** 换皮肤弹窗：五套 design 皮肤 + 第六套「原版」 */
export default function SkinDialog({ skin, onPick, onClose }) {
  return (
    <div className="skin-mask" onClick={onClose}>
      <div
        className="skin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="换一套皮肤"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="skin-dialog-head">
          <div>
            <div className="skin-crumb">SKIN SHOP</div>
            <h2>换一套皮肤</h2>
          </div>
          <button className="skin-close" onClick={onClose} aria-label="关闭">×</button>
        </div>
        <div className="skin-grid">
          {SKINS.map((s) => (
            <button
              key={s.id}
              className={`skin-swatch ${skin === s.id ? 'on' : ''}`}
              onClick={() => onPick(s.id)}
            >
              <span className="skin-swatch-color" style={{ background: s.color }} />
              <strong>{s.name}</strong>
              <small>{s.desc}</small>
            </button>
          ))}
        </div>
        <p className="skin-tip">前五套来自 design/ 设计稿；第六套「原版」是改版前的旧首页。选好后页面会刷新一次。</p>
      </div>
    </div>
  );
}
