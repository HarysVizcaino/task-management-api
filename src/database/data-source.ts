import 'dotenv/config';
import { DataSource, DataSourceOptions } from 'typeorm';

export function buildDataSourceOptions(): DataSourceOptions {
  return {
    type: 'postgres',
    host: process.env.DATABASE_HOST ?? 'localhost',
    port: Number(process.env.DATABASE_PORT ?? 5432),
    username: process.env.DATABASE_USER ?? 'eagleview',
    password: process.env.DATABASE_PASSWORD ?? 'eagleview',
    database: process.env.DATABASE_NAME ?? 'eagleview_tasks',
    entities: [__dirname + '/../**/*.entity.{ts,js}'],
    migrations: [__dirname + '/migrations/*.{ts,js}'],
    synchronize: false,
    logging:
      process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  };
}

const dataSource = new DataSource(buildDataSourceOptions());
export default dataSource;
