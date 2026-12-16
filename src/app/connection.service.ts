import { EventEmitter, Injectable } from '@angular/core';
import type { IMqttMessage, MqttService } from 'ngx-mqtt';
import { from, Observable, switchMap } from 'rxjs';
import { ConfigService } from './config.service';

/**
 * The old channel (MQTT). Topics (under config.mqtt.topicRoot):
 *   parties/{party}/chat         {op:'msg', mode, msg, sender} | {op:'roll', character, field, result}
 *   parties/{party}/status       {status:'up'|'down'|'join', character, data?}
 *   parties/{party}/{character}  GM → player commands: {op:'roll'|'forceroll', field} | {op:'set', field, value} | {op:'msg', ...}
 *
 * The MQTT client is loaded and connected only when a party on the old channel needs it
 * (its master view or a sheet opened from it): no broker connection on other pages.
 *
 * NOTE: the default broker is public and unauthenticated; anyone who knows a party id can
 * read and publish. Point config.mqtt at a private broker with auth before real use.
 */
@Injectable({
  providedIn: 'root'
})
export class ConnectionService {
  private obs: Map<string, EventEmitter<any>> = new Map<string, EventEmitter<any>>();
  private client?: Promise<MqttService>;

  constructor(private config: ConfigService) {}

  /** The MQTT client, loaded and connected on first use. */
  private mqtt(): Promise<MqttService> {
    if (!this.client) {
      this.client = import('ngx-mqtt').then(({ MqttService }) => {
        const m = this.config.config.mqtt;
        const svc = new MqttService({ connectOnCreate: false });
        svc.connect({ hostname: m.hostname, port: m.port, path: m.path, protocol: m.protocol });
        return svc;
      });
    }
    return this.client;
  }

  /** Whether the old channel was opened on this page (sheets publish only then). */
  get open(): boolean {
    return !!this.client;
  }

  private party(partyId: string, ...rest: string[]) {
    return this.config.topic('parties', partyId, ...rest);
  }

  private publish(topic: string, payload: any) {
    this.mqtt().then((m) => m.unsafePublish(topic, JSON.stringify(payload)));
  }

  private observeTopic(topic: string): Observable<IMqttMessage> {
    return from(this.mqtt()).pipe(switchMap((m) => m.observe(topic)));
  }

  sendMessage(partyId: string, mode: string, sender: string, receiver: string | undefined, msg: string | null) {
    if (!msg) return;
    if (receiver === 'all') {
      this.publish(this.party(partyId, 'chat'), { op: 'msg', mode, msg, sender });
    } else if (sender === 'master' && receiver) {
      this.publish(this.party(partyId, receiver), { op: 'msg', mode, msg });
    }
  }

  getChatConnection(charId: string, partyId: string): Observable<IMqttMessage> {
    return this.observeTopic(this.party(partyId, 'chat'));
  }

  getStatusConnection(partyId: string): Observable<IMqttMessage> {
    return this.observeTopic(this.party(partyId, 'status'));
  }

  sendRoll(characterId: string, partyId: string, field: string, result: any) {
    const snd = { op: 'roll', character: characterId, field, result };
    this.publish(this.party(partyId, 'chat'), snd);
    return snd;
  }

  /** Local fan-out of GM commands to the widgets bound to `field`. */
  observe(field: string): Observable<any> {
    if (!this.obs.has(field)) this.obs.set(field, new EventEmitter<any>());
    return this.obs.get(field)!;
  }

  emit(field: string, msg: any) {
    if (!this.obs.has(field)) this.obs.set(field, new EventEmitter<any>());
    this.obs.get(field)!.emit(msg);
  }

  sendCommand(partyId: string, charId: string, command: any) {
    this.publish(this.party(partyId, charId), command);
  }

  getMasterConnection(charId: string, partyId: string): Observable<IMqttMessage> {
    return this.observeTopic(this.party(partyId, charId));
  }

  disconnect(characterId: string, partyId: string) {
    if (this.client) this.publish(this.party(partyId, 'status'), { status: 'down', character: characterId });
  }

  ping(characterId: string, partyId: string) {
    this.publish(this.party(partyId, 'status'), { status: 'up', character: characterId });
  }

  joinParty(characterId: string, partyId: string, char: any) {
    this.publish(this.party(partyId, 'status'), { status: 'join', character: characterId, data: char });
  }
}
