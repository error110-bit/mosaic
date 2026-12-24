# Raft

Review: unreviewed
Keywords: consensus, distributed systems, leader election, log replication, replication, cluster, servers, network partition, split brain, fault tolerance

## In short

A set of rules that lets several servers keep the same data, even when some of them fail. They elect one leader, and a change only counts once more than half of the servers have it.

## Facts

- Consensus algorithms let a group of machines work together as one, and keep working when some of them fail. [paper: 1 Introduction]
- If copies start the same and run the same operations in the same order, they end up the same. [mit: Replicated state machine]
- A server is a follower, a candidate or the leader. Normally there is exactly one leader and the rest are followers. [paper: 5.1 Raft basics]
- The leader handles all requests from clients. [paper: 5.1 Raft basics]
- Time is divided into numbered terms. Each term begins with an election and has at most one leader. [paper: 5.1 Raft basics]
- A server that learns of a higher term updates its own. If it was a leader or candidate, it becomes a follower. [paper: 5.1 Raft basics]
- The leader regularly sends heartbeats. A follower that hears nothing for a whole election timeout starts an election. [paper: 5.2 Leader election]
- To start an election, a follower raises its term, votes for itself and asks all the others for their vote. [paper: 5.2 Leader election]
- Each server votes for at most one candidate per term, and a candidate needs votes from a majority of all the servers. So at most one can win. [paper: 5.2 Leader election]
- The majority is counted from all the servers, not only the ones still running. [mit: Leader election]
- If votes are split and nobody gets a majority, the candidates time out and start a new election in a new term. [paper: 5.2 Leader election]
- Election timeouts are random, for example 150 to 300 ms, which makes split votes rare and quick to resolve. [paper: 5.2 Leader election]
- The leader adds each change to its log, then sends it to the other servers. [paper: 5.3 Log replication]
- A change is committed once the leader that created it has stored it on a majority of the servers. The leader then applies it and answers the client. [paper: 5.3 Log replication]
- Followers learn that a change is committed from the leader's later messages, including heartbeats. [paper: 5.3 Log replication]
- When a follower's log differs from the leader's, the leader makes the follower's log match its own. Conflicting entries are overwritten. [paper: 5.3 Log replication]
- A server refuses to vote for a candidate whose log is less up to date than its own. This keeps a server from winning unless it has every committed change. [paper: 5.4.1 Election restriction]
- A leader only counts copies to commit changes from its own term. Earlier changes become committed along with them. [paper: 5.4.2 Committing entries from previous terms]
- If a server is down, the leader keeps retrying, so the server catches up when it returns. [paper: 5.5 Follower and candidate crashes]
- When the network splits, a leader cut off with a minority cannot commit anything new, so there are never two sides saving different things. [mit: Leader election]
- Five servers can lose two and keep working. [paper: 5.1 Raft basics; etcd: What is failure tolerance?]
- Without a majority, a cluster stops accepting updates. Once enough servers can reach each other again, it carries on. [etcd: What is failure tolerance?]

## Common mix-ups

- "A change is saved when the leader has it." It is only safe once a majority has it. [paper: 5.3 Log replication]
- "Every server must have a change before it counts." A majority is enough, so one slow server does not hold up the rest. [paper: 5.3 Log replication]
- "There can never be two servers that think they lead." An old leader that is cut off may still think so. It cannot commit anything. [mit: Leader election]
- "If the leader hears nothing back, the other server has crashed." A crashed server and a broken network look the same from outside. [mit: Replicated state machine]
- "Six servers are safer than five." Both can lose only two. [etcd: What is failure tolerance?]

## Ways to show it

- Servers in a ring with a countdown around each one, and messages travelling between them.
- Slow time down until single messages can be followed.
- Let the learner unplug the leader, or cut the network in two, and watch what the servers do.
- The Secret Lives of Data (thesecretlivesofdata.com/raft) is a well-known animated explanation.

## Sources

- paper: [In Search of an Understandable Consensus Algorithm (Ongaro and Ousterhout)](https://raft.github.io/raft.pdf)
- mit: [MIT 6.5840 lecture notes: Raft](https://pdos.csail.mit.edu/6.824/notes/l-raft.txt)
- etcd: [etcd FAQ](https://etcd.io/docs/v3.5/faq/)
