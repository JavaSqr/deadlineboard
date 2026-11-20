export class AppError extends Error {}

const CONSTRAINT_MESSAGES = {
  uq_active_assignment: 'An active assignment with this title already exists in this group.',
  student_group_parent_group_id_name_key: 'A group with this name already exists here.',
  reminder_rule_user_id_assignment_id_minutes_before_key: 'You already have this reminder.'
};

export function translateError(error) {
  if (error instanceof AppError) {
    return error;
  }
  if (error.code === '42501') {
    return new AppError('You are not allowed to do this.');
  }
  if (error.code === '23505' && CONSTRAINT_MESSAGES[error.constraint]) {
    return new AppError(CONSTRAINT_MESSAGES[error.constraint]);
  }
  if (error.code === '23514' && /subgroup/.test(error.message)) {
    return new AppError('A subgroup cannot have its own subgroups.');
  }
  return error;
}

export async function guarded(work) {
  try {
    return await work();
  } catch (error) {
    throw translateError(error);
  }
}
