import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp } from '../../src/app';

export async function setupTestDb(): Promise<MongoMemoryServer> {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  return mongod;
}

export async function teardownTestDb(mongod: MongoMemoryServer): Promise<void> {
  await mongoose.disconnect();
  await mongod.stop();
}

export function getTestApp() {
  return createApp();
}
