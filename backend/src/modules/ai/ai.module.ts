import { Module } from '@nestjs/common';
import { GoalsModule } from '../goals/goals.module';
import { ResaleModule } from '../resale/resale.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';

@Module({
  imports: [GoalsModule, ResaleModule],
  controllers: [AiController],
  providers: [AiService],
})
export class AiModule {}
