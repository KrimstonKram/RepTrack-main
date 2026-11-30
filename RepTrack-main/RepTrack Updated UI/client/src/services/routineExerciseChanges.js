function uniqueExerciseNames(routine) {
  const names = new Map()
  ;(routine?.exercises || []).forEach((exercise) => {
    const name = typeof exercise === 'string' ? exercise : exercise.name
    const key = name?.trim().toLowerCase()
    if (key && !names.has(key)) names.set(key, name.trim())
  })
  return names
}

export function getRoutineExerciseChanges(previousRoutine, nextRoutine) {
  const previousNames = uniqueExerciseNames(previousRoutine)
  const nextNames = uniqueExerciseNames(nextRoutine)
  return {
    added: [...nextNames.entries()]
      .filter(([key]) => !previousNames.has(key))
      .map(([, name]) => name),
    removed: [...previousNames.entries()]
      .filter(([key]) => !nextNames.has(key))
      .map(([, name]) => name),
  }
}
