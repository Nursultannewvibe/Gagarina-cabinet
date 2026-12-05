/**
 * Еженедельная резервная копия кабинета Zerdeli Гагарина 93 → Google Диск.
 * Где: script.google.com в аккаунте zerdeli.ala@gmail.com.
 * Настройка: Свойства проекта → Свойства скрипта → BACKUP_KEY = ключ из кабинета
 *   («⚙️ Настройки» → «🔑 Новый ключ для автокопии»). Затем один раз запустить setup().
 */
const URL_API = 'https://zerdeli-edu.webflow.io/kabinet/api';
const FOLDER_ID = '1x9ZsKLSSG8sT6cqz1yopSHsqOKDrDQLs'; // Zerdeli Gagarina / 01 Резервные копии кабинета
const KEEP = 52;                                       // хранить последний год копий
const ALERT_TO = 'zerdeli.ala@gmail.com';

function backup() {
  const key = PropertiesService.getScriptProperties().getProperty('BACKUP_KEY');
  if (!key) throw new Error('Нет BACKUP_KEY в свойствах скрипта');
  let res, lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      res = UrlFetchApp.fetch(URL_API, { method: 'post', contentType: 'application/json', payload: '{}', headers: { 'x-zk': '1', 'x-backup-key': key }, muteHttpExceptions: true });
      if (res.getResponseCode() === 200) break;
      lastErr = 'HTTP ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300);
    } catch (e) { lastErr = String(e); }
    Utilities.sleep(20000);
  }
  if (!res || res.getResponseCode() !== 200) { notify('не удалась', lastErr); throw new Error(lastErr); }
  const data = JSON.parse(res.getContentText());
  if (data.format !== 'zerdeli-kabinet-backup' || !data.counts || !data.counts.students) { notify('пустая или битая', res.getContentText().slice(0, 300)); throw new Error('bad backup'); }
  const day = Utilities.formatDate(new Date(), 'Asia/Almaty', 'yyyy-MM-dd');
  const folder = DriveApp.getFolderById(FOLDER_ID);
  folder.createFile('kabinet-backup-' + day + '.json', res.getContentText(), 'application/json');
  // удаляем самые старые копии сверх KEEP
  const files = []; const it = folder.getFilesByType('application/json');
  while (it.hasNext()) files.push(it.next());
  files.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(KEEP).forEach(f => f.setTrashed(true));
  console.log('OK', day, JSON.stringify(data.counts));
}

function notify(what, details) {
  MailApp.sendEmail(ALERT_TO, 'Zerdeli кабинет: резервная копия ' + what, 'Автокопия кабинета Гагарина 93 ' + what + '.\n\n' + details + '\n\nПроверьте ключ BACKUP_KEY и сайт https://zerdeli-edu.webflow.io/kabinet');
}

// Запустить один раз: создаёт расписание (каждое воскресенье ~03:00 по Алматы) и делает первую копию
function setup() {
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('backup').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).inTimezone('Asia/Almaty').create();
  backup();
}
