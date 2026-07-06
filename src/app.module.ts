import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { RequestUserMiddleware } from './common/auth/request-user.middleware';
import { RequestIdMiddleware } from './common/observability/request-id.middleware';
import { buildDataSourceOptions } from './database/data-source';
import { HealthModule } from './health/health.module';
import { NotificationsModule } from './notifications/notifications.module';
import { TasksModule } from './tasks/tasks.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      useFactory: () => ({
        ...buildDataSourceOptions(),
        autoLoadEntities: true,
      }),
    }),
    UsersModule,
    TasksModule,
    NotificationsModule,
    HealthModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('{*splat}');
    consumer
      .apply(RequestUserMiddleware)
      .exclude('health', 'health/ready', 'docs', 'docs-json', 'docs/{*splat}')
      .forRoutes('{*splat}');
  }
}
