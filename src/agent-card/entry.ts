/** The standalone bundle, served at /agent-card.js (scripts/build-agent-card.mjs). */
import { defineAgentCard } from './agent-card';

export * from './card-core';
export { AgentCardElement, defineAgentCard } from './agent-card';

defineAgentCard();
