const customer = {
  type: 'object',
  properties: {
    id: { type: 'integer', example: 1 },
    name: { type: 'string', example: 'Ali' },
    status: { type: 'string', enum: ['Waiting', 'Serving', 'Completed'], example: 'Waiting' },
    createdAt: { type: 'string', format: 'date-time' },
    servedAt: { type: 'string', format: 'date-time', nullable: true },
    completedAt: { type: 'string', format: 'date-time', nullable: true },
  },
};

const error = (message) => ({
  content: {
    'application/json': {
      schema: { $ref: '#/components/schemas/Error' },
      example: { error: message },
    },
  },
});

const idParam = {
  name: 'id',
  in: 'path',
  required: true,
  schema: { type: 'integer', minimum: 1 },
  example: 1,
};

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'Smart Queue API',
    version: '1.0.0',
    description: 'Simple queue management API (Node.js + PostgreSQL)',
  },
  servers: [{ url: '/' }],
  tags: [{ name: 'Queue' }],
  paths: {
    '/api/queue': {
      post: {
        tags: ['Queue'],
        summary: 'Add a new customer to the queue',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name'],
                properties: { name: { type: 'string', minLength: 1, maxLength: 100, example: 'Ali' } },
              },
            },
          },
        },
        responses: {
          201: {
            description: 'Customer created',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/CustomerWithPosition' } } },
          },
          400: { description: 'Invalid name', ...error('name is required (1-100 characters)') },
        },
      },
      get: {
        tags: ['Queue'],
        summary: 'List all waiting customers (FIFO order)',
        responses: {
          200: {
            description: 'Waiting customers',
            content: {
              'application/json': {
                schema: { type: 'array', items: { $ref: '#/components/schemas/CustomerWithPosition' } },
              },
            },
          },
        },
      },
    },
    '/api/queue/next': {
      post: {
        tags: ['Queue'],
        summary: 'Call the next waiting customer (Waiting → Serving)',
        description:
          'Safe under concurrent calls: uses SELECT ... FOR UPDATE SKIP LOCKED, so the same customer is never called twice.',
        responses: {
          200: {
            description: 'Called customer',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Customer' } } },
          },
          404: { description: 'Queue is empty', ...error('Queue is empty') },
        },
      },
    },
    '/api/queue/{id}': {
      get: {
        tags: ['Queue'],
        summary: 'Get a customer and their position in the queue',
        parameters: [idParam],
        responses: {
          200: {
            description: 'Customer (position is null unless status is Waiting)',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/CustomerWithPosition' } } },
          },
          400: { description: 'Invalid id', ...error('Invalid id') },
          404: { description: 'Not found', ...error('Customer not found') },
        },
      },
      delete: {
        tags: ['Queue'],
        summary: 'Remove a customer from the queue',
        parameters: [idParam],
        responses: {
          204: { description: 'Deleted' },
          400: { description: 'Invalid id', ...error('Invalid id') },
          404: { description: 'Not found', ...error('Customer not found') },
        },
      },
    },
    '/api/queue/{id}/complete': {
      post: {
        tags: ['Queue'],
        summary: 'Finish serving a customer (Serving → Completed)',
        parameters: [idParam],
        responses: {
          200: {
            description: 'Completed customer',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Customer' } } },
          },
          400: { description: 'Invalid id', ...error('Invalid id') },
          404: { description: 'Not found', ...error('Customer not found') },
          409: { description: 'Customer is not being served', ...error('Customer is not being served') },
        },
      },
    },
  },
  components: {
    schemas: {
      Customer: customer,
      CustomerWithPosition: {
        allOf: [
          { $ref: '#/components/schemas/Customer' },
          { type: 'object', properties: { position: { type: 'integer', nullable: true, example: 1 } } },
        ],
      },
      Error: { type: 'object', properties: { error: { type: 'string' } } },
    },
  },
};