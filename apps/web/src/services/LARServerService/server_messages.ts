import { Observable, Subject } from 'rxjs'
import type { SSEMessage } from '@autorecord/http-server'

const openSubject = new Subject<void>()
export const serverMessagesOpened = openSubject.asObservable()

const eventSubject = new Subject<SSEMessage>()

export function connectServerMessages(baseURL: string) {
  const es = new EventSource(`${baseURL}/events`)
  es.onopen = () => openSubject.next()
  es.onerror = console.error
  es.onmessage = (e) => {
    const msg = JSON.parse(e.data) as SSEMessage
    eventSubject.next(msg)
  }
}

export function getServerMessages(): Observable<SSEMessage> {
  return eventSubject
}
