/** 사장님 Gmail(Google Apps Script)에 붙여넣는 코드. 새 네이버 예약 메일만 홈페이지로 보낸다. */
export const naverMailScript = (url: string, key: string): string => `var URL_ = "${url}";
var KEY = "${key}";

function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger("run").timeBased().everyMinutes(5).create();
  run();
}

function run() {
  var props = PropertiesService.getScriptProperties();
  var done = JSON.parse(props.getProperty("done") || "[]");
  var mails = [];
  GmailApp.search('from:(naver.com OR navercorp.com) subject:"네이버 예약" newer_than:7d', 0, 100).forEach(function (thread) {
    thread.getMessages().forEach(function (m) {
      if (done.indexOf(m.getId()) < 0 && m.getSubject().indexOf("네이버 예약") >= 0) mails.push(m);
    });
  });
  mails.sort(function (a, b) { return a.getDate() - b.getDate(); });
  var failed = 0;
  mails.forEach(function (m) {
    var res = UrlFetchApp.fetch(URL_, {
      method: "post",
      contentType: "application/json",
      headers: { "x-naver-key": KEY },
      payload: JSON.stringify({ subject: m.getSubject(), body: m.getPlainBody().slice(0, 20000) }),
      muteHttpExceptions: true
    });
    Logger.log(res.getResponseCode() + " " + res.getContentText());
    if (res.getResponseCode() === 200) done.push(m.getId());
    else failed++;
  });
  props.setProperty("done", JSON.stringify(done.slice(-300)));
  if (failed) throw new Error("홈페이지에 등록하지 못한 예약 메일 " + failed + "건");
}
`;
