import { APP_META } from "../../constants/config";
import type { IntegrityIssue, SettingsRecord, StorageSummary } from "../../types/models";
import { formatBytes } from "../../utils/bytes";

export function SettingsView({
  settings,
  summary,
  integrityIssues,
  onToggle,
  onRefreshSummary,
  onRequestPersistence,
  onCleanupTemp,
  onRunIntegrityCheck,
  onDeleteAnalysisCache,
  onDeleteEverything,
}: {
  settings: SettingsRecord | null;
  summary: StorageSummary | null;
  integrityIssues: IntegrityIssue[];
  onToggle: (
    key: keyof Pick<
      SettingsRecord,
      "keepScreenAwakeWhilePlaying" | "showTechnicalDetails" | "confirmTrackDeletion"
    >,
  ) => void;
  onRefreshSummary: () => void;
  onRequestPersistence: () => void;
  onCleanupTemp: () => void;
  onRunIntegrityCheck: () => void;
  onDeleteAnalysisCache: () => void;
  onDeleteEverything: () => void;
}) {
  return (
    <section className="screen" aria-labelledby="settings-title">
      <div className="screen__header">
        <div>
          <h1 id="settings-title">設定</h1>
          <p>{APP_META.version}</p>
        </div>
        <button type="button" onClick={onRefreshSummary}>
          更新
        </button>
      </div>

      <section className="settings-section">
        <h2>ストレージ</h2>
        <dl className="stats-grid">
          <div>
            <dt>登録曲数</dt>
            <dd>{summary?.trackCount ?? 0}</dd>
          </div>
          <div>
            <dt>WAV合計</dt>
            <dd>{formatBytes(summary?.wavBytes ?? 0)}</dd>
          </div>
          <div>
            <dt>解析済み</dt>
            <dd>{summary?.readyCount ?? 0}</dd>
          </div>
          <div>
            <dt>解析待ち</dt>
            <dd>{summary?.pendingCount ?? 0}</dd>
          </div>
          <div>
            <dt>解析失敗</dt>
            <dd>{summary?.failedCount ?? 0}</dd>
          </div>
          <div>
            <dt>削除済み曲用キャッシュ</dt>
            <dd>{summary?.analysisCacheCount ?? 0}</dd>
          </div>
          <div>
            <dt>キャッシュ概算</dt>
            <dd>{formatBytes(summary?.analysisCacheApproxBytes ?? 0)}</dd>
          </div>
          <div>
            <dt>ブラウザ使用量</dt>
            <dd>{summary?.browserUsageBytes ? formatBytes(summary.browserUsageBytes) : "-"}</dd>
          </div>
          <div>
            <dt>ブラウザ上限</dt>
            <dd>{summary?.browserQuotaBytes ? formatBytes(summary.browserQuotaBytes) : "-"}</dd>
          </div>
          <div>
            <dt>ストレージ保護</dt>
            <dd>{summary?.persisted ? "許可済み" : "未許可"}</dd>
          </div>
          <div>
            <dt>一時ファイル</dt>
            <dd>{summary?.tempFileCount ?? 0}</dd>
          </div>
          <div>
            <dt>OPFS</dt>
            <dd>{summary?.opfsAvailable ? "利用中" : "未対応"}</dd>
          </div>
        </dl>
        {!summary?.persisted ? (
          <p className="notice notice--inline">
            iPhoneの空き容量やSafariの設定により、保存データが整理される可能性があります。
          </p>
        ) : null}
        <p className="notice notice--inline">
          Safariのサイトデータを削除すると、保存済みWAVも削除されます。
        </p>
        <div className="toolbar">
          <button type="button" onClick={onRequestPersistence}>
            保護を要求
          </button>
          <button type="button" onClick={onCleanupTemp}>
            一時整理
          </button>
          <button type="button" onClick={onRunIntegrityCheck}>
            整合性チェック
          </button>
        </div>
      </section>

      <section className="settings-section">
        <h2>表示と再生</h2>
        <label className="switch-row">
          <span>再生中は画面を維持</span>
          <input
            type="checkbox"
            checked={settings?.keepScreenAwakeWhilePlaying ?? true}
            onChange={() => onToggle("keepScreenAwakeWhilePlaying")}
          />
        </label>
        <label className="switch-row">
          <span>技術情報を表示</span>
          <input
            type="checkbox"
            checked={settings?.showTechnicalDetails ?? false}
            onChange={() => onToggle("showTechnicalDetails")}
          />
        </label>
        <label className="switch-row">
          <span>曲削除を確認</span>
          <input
            type="checkbox"
            checked={settings?.confirmTrackDeletion ?? true}
            onChange={() => onToggle("confirmTrackDeletion")}
          />
        </label>
      </section>

      {integrityIssues.length > 0 ? (
        <section className="settings-section">
          <h2>整合性チェック</h2>
          {integrityIssues.map((issue) => (
            <div className={`issue issue--${issue.severity}`} key={issue.id}>
              <strong>{issue.message}</strong>
              <span>{issue.repairHint}</span>
            </div>
          ))}
        </section>
      ) : null}

      <section className="settings-section">
        <h2>データ削除</h2>
        <button type="button" onClick={onDeleteAnalysisCache}>
          解析キャッシュを削除
        </button>
        <button className="danger-action" type="button" onClick={onDeleteEverything}>
          すべてのアプリデータを削除
        </button>
      </section>

      <section className="settings-section">
        <h2>ライセンスと制限</h2>
        <p>本体は完全ローカル処理です。WAV、ファイル名、利用状況を外部APIへ送信しません。</p>
        <p>libebur128はMIT Licenseです。WASM再ビルドにはEmscriptenが必要です。</p>
        <p>バックグラウンド中の次曲自動開始はiOS/WebKitの制約を受けるため、実機確認が必要です。</p>
      </section>
    </section>
  );
}
