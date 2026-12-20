/**
 * Milaan: send bills from Gmail.
 *
 * Purpose: every hour, find new emails that carry a bill (PDF or photo)
 * and send the attachment to Milaan, which reads it, checks it and books
 * it if it is made out to your GSTIN. Runs in your own Google account;
 * it reads mail, adds a label, and sends nothing anywhere but Milaan.
 *
 * Set up: paste into a new project at script.google.com, fill in the two
 * lines below, choose "start" in the toolbar and press Run. Run "stop"
 * to end it.
 */

// ----- Your Milaan address, e.g. https://milaan.onrender.com
var MILAAN_URL = 'https://YOUR-MILAAN-ADDRESS';
// ----- Your access code, from the Your files page.
var ACCESS_CODE = 'XXXX-XXXX-XXXX';

// ----- Which emails to look at; change it to suit your suppliers.
var SEARCH =
   'has:attachment newer_than:30d ' +
   '(invoice OR bill OR "tax invoice" OR GSTIN)';
var DONE_LABEL = 'Milaan/sent';
var TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
var MAX_BYTES = 5 * 1024 * 1024;
// ----- Emails handled per run, so one run stays within Google's limit.
var THREADS_PER_RUN = 15;

/**
 * Purpose: turn the hourly check on and run it once now.
 */
function start() {
   stop();
   ScriptApp.newTrigger('sendNewBills').timeBased().everyHours(1).create();
   sendNewBills();
}

/**
 * Purpose: turn the hourly check off.
 */
function stop() {
   ScriptApp.getProjectTriggers().forEach(function (trigger) {
      ScriptApp.deleteTrigger(trigger);
   });
}

/**
 * Purpose: send the attachments of every matching email not sent yet. A
 * thread is labelled only when all its bills got an answer, so a failed
 * one is tried again next hour; Milaan ignores files it already has. A
 * reply with a new bill on a labelled thread is not looked at again.
 */
function sendNewBills() {
   var label =
      GmailApp.getUserLabelByName(DONE_LABEL) ||
      GmailApp.createLabel(DONE_LABEL);
   var query = SEARCH + ' -label:' + DONE_LABEL.replace('/', '-').toLowerCase();
   var threads = GmailApp.search(query, 0, THREADS_PER_RUN);
   threads.forEach(function (thread) {
      var answered = true;
      thread.getMessages().forEach(function (message) {
         message.getAttachments().forEach(function (file) {
            if (TYPES.indexOf(file.getContentType()) < 0) return;
            if (file.getSize() > MAX_BYTES) return;
            answered = sendOne(file) && answered;
         });
      });
      if (answered) thread.addLabel(label);
   });
}

/**
 * Purpose: send one attachment. True when Milaan gave a final answer:
 * booked (200) or not fit to book (422). Anything else is retried.
 */
function sendOne(file) {
   var response = UrlFetchApp.fetch(MILAAN_URL + '/api/inbox', {
      method: 'post',
      headers: { 'x-milaan-code': ACCESS_CODE },
      payload: { file: file.copyBlob(), from: 'Gmail' },
      muteHttpExceptions: true,
   });
   var status = response.getResponseCode();
   console.log(file.getName() + ': ' + status + ' ' + response.getContentText());
   if (status === 401) throw new Error('Milaan does not know this access code.');
   return status === 200 || status === 422;
}
