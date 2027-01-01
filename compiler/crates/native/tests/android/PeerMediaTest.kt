package org.oxy.robolectric

import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.Assert.assertFalse
import org.junit.Test
import so.oxy.bloom.std.PeerGathering

class PeerMediaTest {
  @Test fun anEmptyRoundWaitsForALateRoute() = runBlocking {
    val gathering = PeerGathering()
    gathering.gatheringDone(true)
    gathering.candidate("  ")
    val offer = async(start = CoroutineStart.UNDISPATCHED) { gathering.await() }
    assertFalse(offer.isCompleted)
    gathering.candidate("candidate:wifi")
    withTimeout(1000) { offer.await() }
  }

  @Test fun anotherRoundWaitsForItsOwnCompletion() = runBlocking {
    val gathering = PeerGathering()
    gathering.gatheringDone(true)
    gathering.gatheringDone(false)
    gathering.candidate("candidate:wifi")
    val answer = async(start = CoroutineStart.UNDISPATCHED) { gathering.await() }
    assertFalse(answer.isCompleted)
    gathering.gatheringDone(true)
    withTimeout(1000) { answer.await() }
  }

  @Test fun closingUnblocksAnEmptyOffer() = runBlocking {
    val gathering = PeerGathering()
    val offer = async(start = CoroutineStart.UNDISPATCHED) { gathering.await() }
    assertFalse(offer.isCompleted)
    gathering.close()
    gathering.close()
    withTimeout(1000) { offer.await() }
  }
}
