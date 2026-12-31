import { impactArt } from "../party.js";
import { usePartyHits } from "../usePartyHits.js";
export function FlatHit({ seat }: { seat: number }) {
  const hits = usePartyHits(seat);
  return (
    <>
      {hits.slice(-1).map((hit) => (
        <em
          aria-hidden="true"
          className="flat-hit"
          data-kind={hit.kind}
          key={hit.at}
          style={{
            left: 7,
            animation: hit.reduced ? "none" : undefined,
          }}
        >
          <img
            width="26"
            height="26"
            alt=""
            src={`/art/party/${impactArt(hit.kind)}.svg`}
          />
        </em>
      ))}
    </>
  );
}
