import 'reflect-metadata';
import path from 'node:path';
import { DataSource } from 'typeorm';
import { BlockedIP } from './entities/BlockedIP';
import { Emoji } from './entities/Emoji';
import { Note } from './entities/Note';
import { Reaction } from './entities/Reaction';
import { User } from './entities/User';

const databaseFile = process.env.DATABASE_FILE || 'anonote.sqlite';
const databasePath = path.resolve(process.cwd(), 'instance', databaseFile);

export const AppDataSource = new DataSource({
  type: 'sqlite',
  database: databasePath,
  entities: [User, Note, BlockedIP, Emoji, Reaction],
  synchronize: true,
  logging: false,
});
