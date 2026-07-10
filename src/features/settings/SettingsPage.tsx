import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Palette, Upload, Download, Trash2, Plus, X, RefreshCw, FolderOpen } from 'lucide-react';
import { useSessionStore } from '../../store/sessionStore';
import { useThemeStore } from '../../store/themeStore';
import { checkCompatibility } from '../../services/migrateImages';
import { restoreFromBackup, authorizeSafFolder, getStoredSafUri } from '../../services/externalStorage';
import { restoreImages } from '../../services/imageStorage';
import { useEffect } from 'react';
import './SettingsPage.css';

function RegexList({ items, onChange, placeholder }: { items: string[]; onChange: (list: string[]) => void; placeholder: string }) {
  const [input, setInput] = useState('');

  const add = () => {
    const v = input.trim();
    if (v && !items.includes(v)) {
      onChange([...items, v]);
      setInput('');
    }
  };

  return (
    <div>
      {items.map((item, i) => (
        <div key={i} className="regex-row">
          <input type="text" value={item} readOnly />
          <button onClick={() => onChange(items.filter((_, j) => j !== i))}><X size={14} /></button>
        </div>
      ))}
      <div className="regex-row">
        <input
          type="text"
          placeholder={placeholder}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <button onClick={add}><Plus size={14} /></button>
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const navigate = useNavigate();
  const { config, updateConfig, clearCache } = useSessionStore();
  const { config: themeConfig, applyPreset, exportJSON, importJSON } = useThemeStore();
  const [compatMsg, setCompatMsg] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [safAuthorized, setSafAuthorized] = useState(false);

  useEffect(() => {
    getStoredSafUri().then((uri) => setSafAuthorized(!!uri));
  }, []);

  const handleImportTheme = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = () => importJSON(reader.result as string);
        reader.readAsText(file);
      }
    };
    input.click();
  };

  const handleExportTheme = () => {
    const blob = new Blob([exportJSON()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fly-anytime-theme-${themeConfig.name}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="settings-page">
      <header className="settings-bar">
        <button className="icon-btn" onClick={() => navigate(-1)}>
          <ArrowLeft size={22} />
        </button>
        <h2>设置</h2>
      </header>

      <div className="settings-body">
        {/* Connection */}
        <section className="settings-section">
          <h3>连接</h3>
          <label>
            服务器 IP
            <input
              type="text"
              value={config.serverHost}
              onChange={(e) => updateConfig({ serverHost: e.target.value })}
            />
          </label>
          <label>
            端口
            <input
              type="number"
              value={config.serverPort}
              onChange={(e) => updateConfig({ serverPort: Number(e.target.value) })}
            />
          </label>
        </section>

        {/* Generation */}
        <section className="settings-section">
          <h3>生成</h3>
          <label>
            超时时间（分钟）
            <select
              value={config.timeoutMinutes}
              onChange={(e) => updateConfig({ timeoutMinutes: Number(e.target.value) })}
            >
              {[1, 2, 5, 10, 15, 20, 30, 60].map((v) => (
                <option key={v} value={v}>{v} 分钟</option>
              ))}
            </select>
          </label>
          <label>
            图片列数
            <select
              value={config.imageColumns ?? 2}
              onChange={(e) => updateConfig({ imageColumns: Number(e.target.value) })}
            >
              {[2, 3, 4].map((v) => (
                <option key={v} value={v}>{v} 列</option>
              ))}
            </select>
          </label>
          <div className="filter-section">
            <label>组件黑名单（匹配任一即排除）</label>
            <RegexList
              items={config.componentBlacklist}
              onChange={(list) => updateConfig({ componentBlacklist: list })}
              placeholder="例如: ^SaveImage$"
            />
            <label style={{ marginTop: 12 }}>组件白名单（匹配任一即入选，空=全部）</label>
            <RegexList
              items={config.componentWhitelist}
              onChange={(list) => updateConfig({ componentWhitelist: list })}
              placeholder="例如: CLIPText"
            />
            <label style={{ marginTop: 12 }}>种子黑名单（class_type，精确匹配）</label>
            <RegexList
              items={config.seedBlacklist ?? []}
              onChange={(list) => updateConfig({ seedBlacklist: list })}
              placeholder="例如: CR Prompt Text"
            />
          </div>
        </section>

        {/* Theme */}
        <section className="settings-section">
          <h3>主题</h3>
          <div className="settings-row">
            <Palette size={18} />
            <span>当前主题: {themeConfig.name}</span>
            <select onChange={(e) => applyPreset(e.target.value)} value={themeConfig.themeMode}>
              <option value="light">浅色</option>
              <option value="dark">深色</option>
            </select>
          </div>
          <button className="settings-btn" onClick={handleImportTheme}>
            <Upload size={16} /> 导入主题
          </button>
          <button className="settings-btn" onClick={handleExportTheme}>
            <Download size={16} /> 导出主题
          </button>
        </section>

        {/* Data */}
        <section className="settings-section">
          <h3>数据</h3>
          <button
            className="settings-btn"
            onClick={async () => {
              setCompatMsg('检查中...');
              const r = await checkCompatibility();
              setCompatMsg(`完成：迁移 ${r.migrated} 张图片，${r.skipped} 张跳过，${r.errors} 张失败`);
              setTimeout(() => setCompatMsg(null), 5000);
            }}
          >
            <RefreshCw size={16} /> 检查兼容性（刷新图片路径）
          </button>
          {compatMsg && <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8 }}>{compatMsg}</p>}
          <button
            className="settings-btn"
            onClick={async () => {
              setBackupMsg('正在打开文件夹选择器...');
              const uri = await authorizeSafFolder();
              if (uri) {
                setSafAuthorized(true);
                setBackupMsg('已授权文件夹。备份数据将保存在此文件夹中，卸载应用后不会丢失。');
              } else {
                setBackupMsg('未选择文件夹或授权被取消。');
              }
              setTimeout(() => setBackupMsg(null), 5000);
            }}
          >
            <FolderOpen size={16} /> {safAuthorized ? '已授权外部文件夹（点击重新选择）' : '授权外部文件夹（卸载保护）'}
          </button>
          <button
            className="settings-btn"
            onClick={async () => {
              setBackupMsg('恢复中...');
              const r = await restoreFromBackup();
              if (r.success) {
                let msg = `已恢复 ${r.restored.length} 项配置`;
                if (r.errors.length > 0) msg += `，${r.errors.length} 项失败: ${r.errors.join('; ')}`;

                // Also restore images from the persistent index
                setBackupMsg(msg + '，正在恢复图片...');
                const imgResult = await restoreImages();
                if (imgResult.restored > 0 || imgResult.errors > 0) {
                  msg += `；图片: ${imgResult.restored} 张恢复`;
                  if (imgResult.errors > 0) msg += `，${imgResult.errors} 张失败`;
                }
                setBackupMsg(msg + '。请重启应用使配置生效。');
              } else {
                setBackupMsg(r.errors.length > 0 ? `恢复失败: ${r.errors.join('; ')}` : '未找到备份文件');
              }
              setTimeout(() => setBackupMsg(null), 8000);
            }}
          >
            <Download size={16} /> 从外部备份恢复配置
          </button>
          {backupMsg && <p style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8 }}>{backupMsg}</p>}
          <button
            className="settings-btn danger"
            onClick={() => {
              if (confirm('确定要清空所有缓存？\n这将删除所有对话记录和已下载的图片，此操作不可撤销。')) {
                clearCache();
              }
            }}
          >
            <Trash2 size={16} /> 清空缓存
          </button>
        </section>
      </div>
    </div>
  );
}
