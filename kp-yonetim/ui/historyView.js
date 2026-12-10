import {
  el,
  replaceChildren,
  svgIcon,
  formatDateTime,
  getPlatformMeta
} from './dom.js';

function statusBadgeForJob(status) {
  const s = String(status || '').toLowerCase();
  if (s.includes('fail') || s.includes('err') || s.includes('hata')) {
    return el('span', { className: 'badge badge--red' }, 'Hata');
  }
  if (s.includes('partial') || s.includes('portal') || s.includes('sandbox') || s.includes('sim')) {
    return el('span', { className: 'badge badge--gold' }, status || 'Kısmi / Sandbox');
  }
  return el('span', { className: 'badge badge--green' }, status || 'Başarılı');
}

export function renderHistoryView(container, state, actions) {
  const syncJobs = state.syncJobs || [];
  const revisions = state.revisions || [];
  const webhooks = state.webhookEvents || [];

  let jobsContent;
  if (syncJobs.length === 0) {
    jobsContent = el(
      'div',
      { className: 'empty-state' },
      el('h3', null, 'Henüz yayın kaydı bulunmuyor'),
      el('p', null, 'Yayın Merkezi üzerinden canlıya alma veya sandbox simülasyonu çalıştırdığınızda tüm iş kayıtları burada listelenir.')
    );
  } else {
    const selectedJob = syncJobs.find((j) => j.id === state.selectedJobId) || syncJobs[0];
    state.selectedJobId = selectedJob?.id || null;

    const jobRows = syncJobs.map((job) => {
      const isSelected = selectedJob && job.id === selectedJob.id;
      const platList = Array.isArray(job.platforms)
        ? job.platforms.map((p) => getPlatformMeta(p).label).join(', ')
        : (job.platform ? getPlatformMeta(job.platform).label : '—');

      return el(
        'tr',
        {
          style: isSelected ? { background: 'var(--bg-paper)' } : null
        },
        el('th', { scope: 'row', className: 'num' }, String(job.id)),
        el('td', { className: 'num' }, formatDateTime(job.startedAt || job.createdAt || job.timestamp)),
        el('td', null, platList),
        el('td', null, statusBadgeForJob(job.status)),
        el('td', { className: 'num' }, String(job.successCount ?? job.updatedCount ?? job.apiCount ?? job.summary?.updated ?? 0)),
        el('td', { className: 'num' }, String(job.portalCount ?? job.errorCount ?? job.queuedCount ?? job.summary?.portal ?? 0)),
        el(
          'td',
          null,
          el(
            'button',
            {
              type: 'button',
              className: `btn btn-sm ${isSelected ? 'btn-primary' : 'btn-secondary'}`,
              'aria-pressed': String(isSelected),
              onClick: () => {
                state.selectedJobId = job.id;
                renderHistoryView(container, state, actions);
              }
            },
            isSelected ? 'Seçili Detay' : 'Detayı Gör'
          )
        )
      );
    });

    const jobDetailBox = selectedJob
      ? el(
          'div',
          { className: 'detail-panel' },
          el(
            'div',
            { className: 'section-header' },
            el('strong', null, `İş Detayı: #${selectedJob.id}`),
            el('span', { className: 'field-hint num' }, formatDateTime(selectedJob.startedAt || selectedJob.createdAt || selectedJob.timestamp))
          ),
          selectedJob.message
            ? el('p', { style: { margin: '0' } }, selectedJob.message)
            : null,
          el(
            'pre',
            { className: 'code-preview' },
            el('code', null, JSON.stringify(selectedJob.details || selectedJob.results || selectedJob, null, 2))
          )
        )
      : null;

    jobsContent = el(
      'div',
      { className: 'history-grid' },
      el(
        'div',
        {
          tabindex: '0',
          role: 'region',
          'aria-labelledby': 'sync-jobs-caption',
          className: 'table-wrapper'
        },
        el(
          'table',
          { className: 'data-table' },
          el('caption', { id: 'sync-jobs-caption', className: 'table-caption num' }, `Son Yayın İşleri (${syncJobs.length} kayıt)`),
          el(
            'thead',
            null,
            el(
              'tr',
              null,
              el('th', { scope: 'col' }, 'İş ID'),
              el('th', { scope: 'col' }, 'Tarih / Saat'),
              el('th', { scope: 'col' }, 'Platformlar'),
              el('th', { scope: 'col' }, 'Durum'),
              el('th', { scope: 'col' }, 'API Güncelleme'),
              el('th', { scope: 'col' }, 'Panel / Export'),
              el('th', { scope: 'col' }, 'İncele')
            )
          ),
          el('tbody', null, ...jobRows)
        )
      ),
      jobDetailBox
    );
  }

  const jobsCard = el(
    'section',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Yayın Geçmişi (Sync Jobs)'),
        el('p', null, 'Platformlara gönderilen fiyat, durum ve katalog senkronizasyon işlerinin sonuçları.')
      )
    ),
    jobsContent
  );

  let revisionsContent;
  if (revisions.length === 0) {
    revisionsContent = el(
      'div',
      { className: 'empty-state' },
      el('h3', null, 'Kayıtlı menü revizyonu yok'),
      el('p', null, 'Menüde veya toplu fiyatlarda yapılan değişiklikler otomatik olarak anlık görüntü (snapshot) oluşturur.')
    );
  } else {
    const revRows = revisions.map((rev) =>
      el(
        'tr',
        null,
        el('th', { scope: 'row', className: 'num' }, String(rev.id)),
        el('td', { className: 'num' }, formatDateTime(rev.createdAt || rev.timestamp)),
        el('td', null, rev.summary || rev.note || rev.reason || 'Menü güncellemesi'),
        el('td', { className: 'num' }, String(rev.counts?.products ?? rev.productCount ?? (Array.isArray(rev.snapshot?.products) ? rev.snapshot.products.length : '—'))),
        el(
          'td',
          null,
          el(
            'button',
            {
              type: 'button',
              className: 'btn btn-secondary btn-sm',
              onClick: () => actions.confirmRestoreRevision(rev)
            },
            svgIcon('restore', 14),
            'Bu Revizyona Geri Dön'
          )
        )
      )
    );

    revisionsContent = el(
      'div',
      {
        tabindex: '0',
        role: 'region',
        'aria-labelledby': 'revisions-caption',
        className: 'table-wrapper'
      },
      el(
        'table',
        { className: 'data-table' },
        el('caption', { id: 'revisions-caption', className: 'table-caption num' }, `Menü Revizyon Anlık Görüntüleri (${revisions.length} kayıt)`),
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { scope: 'col' }, 'Revizyon ID'),
            el('th', { scope: 'col' }, 'Tarih / Saat'),
            el('th', { scope: 'col' }, 'Açıklama / Tetikleyen İşlem'),
            el('th', { scope: 'col' }, 'Ürün Sayısı'),
            el('th', { scope: 'col' }, 'Geri Yükle')
          )
        ),
        el('tbody', null, ...revRows)
      )
    );
  }

  const revisionsCard = el(
    'section',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Menü Revizyonları (Snapshots)'),
        el('p', null, 'İhtiyaç halinde önceki bir menü ve fiyat durumuna tek tıkla geri dönebilirsiniz.')
      )
    ),
    revisionsContent
  );

  let webhookContent;
  if (webhooks.length === 0) {
    webhookContent = el(
      'div',
      { className: 'empty-state' },
      el('h3', null, 'Henüz webhook / geri bildirim kaydı yok'),
      el('p', null, 'Platformlardan gelen katalog onay veya sipariş test callback istekleri burada görünür.')
    );
  } else {
    const whRows = webhooks.map((evt) =>
      el(
        'tr',
        null,
        el('th', { scope: 'row', className: 'num' }, formatDateTime(evt.receivedAt || evt.createdAt || evt.timestamp)),
        el('td', null, getPlatformMeta(evt.platform || evt.source || 'sistem').label),
        el('td', null, evt.eventType || evt.event || evt.type || 'callback'),
        el(
          'td',
          null,
          el(
            'span',
            { className: `badge ${Number(evt.statusCode || 200) >= 400 ? 'badge--red' : 'badge--green'} num` },
            String(evt.statusCode || 200)
          )
        ),
        el(
          'td',
          null,
          el(
            'details',
            null,
            el('summary', null, evt.summary || 'Payload İncele'),
            el(
              'pre',
              { className: 'code-preview', style: { 'margin-block-start': '8px' } },
              el('code', null, JSON.stringify(evt.payload ?? evt.body ?? evt, null, 2))
            )
          )
        )
      )
    );

    webhookContent = el(
      'div',
      {
        tabindex: '0',
        role: 'region',
        'aria-labelledby': 'webhooks-caption',
        className: 'table-wrapper'
      },
      el(
        'table',
        { className: 'data-table' },
        el('caption', { id: 'webhooks-caption', className: 'table-caption num' }, `Webhook & Callback Logları (${webhooks.length} olay)`),
        el(
          'thead',
          null,
          el(
            'tr',
            null,
            el('th', { scope: 'col' }, 'Zaman'),
            el('th', { scope: 'col' }, 'Platform'),
            el('th', { scope: 'col' }, 'Olay Tipi'),
            el('th', { scope: 'col' }, 'HTTP Durum'),
            el('th', { scope: 'col' }, 'Payload / Detay')
          )
        ),
        el('tbody', null, ...whRows)
      )
    );
  }

  const webhooksCard = el(
    'section',
    { className: 'section-card' },
    el(
      'div',
      { className: 'section-header' },
      el(
        'div',
        null,
        el('h2', null, 'Webhook & Callback Logları'),
        el('p', null, 'Platform callback ve sipariş test uç noktalarına ulaşan son olaylar.')
      )
    ),
    webhookContent
  );

  replaceChildren(container, jobsCard, revisionsCard, webhooksCard);
}
