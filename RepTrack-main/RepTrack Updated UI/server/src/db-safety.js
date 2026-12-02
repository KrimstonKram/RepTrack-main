export function assertSafeTestDatabase(environment = process.env) {
  if (environment.NODE_ENV !== 'test') return

  const testDatabaseName = environment.REPTRACK_TEST_DB_NAME
  if (
    !testDatabaseName
    || environment.DB_NAME !== testDatabaseName
    || !/(?:^|_)test(?:_|$)/i.test(testDatabaseName)
  ) {
    throw new Error('Tests require DB_NAME to match a dedicated REPTRACK_TEST_DB_NAME containing "test".')
  }
}
