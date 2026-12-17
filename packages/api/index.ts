// Единственный рукописный файл пакета: сгенерированный index.ts не
// экспортирует singleton client, поэтому переэкспортируем его отсюда.
// Остальное в src/ генерируется @hey-api/openapi-ts и руками не правится.
export { client } from './src/client.gen.ts';
export * from './src/index.ts';
