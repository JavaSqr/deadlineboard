import { InlineKeyboard } from 'grammy';

export function actionKeyboard(assignment) {
  const keyboard = new InlineKeyboard();
  if (assignment.can_confirm) {
    keyboard.text('✅ Confirm', `conf:${assignment.assignment_id}`);
  }
  keyboard.text('🕓 History', `hist:${assignment.assignment_id}`);
  if (assignment.can_delete) {
    keyboard.text('🗑 Delete', `del:${assignment.assignment_id}`);
  }
  return keyboard;
}

export function yesNoKeyboard(yesData, noData = 'cancel') {
  return new InlineKeyboard().text('Yes, delete', yesData).text('No', noData);
}
