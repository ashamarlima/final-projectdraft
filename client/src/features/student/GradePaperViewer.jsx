import { useEffect } from "react";

import {
    ArrowLeft,
    ArrowRight,
    X
} from "lucide-react";

//One term's marked test papers, one page at a time.
//
//The teacher may attach more than one page for a term (the front and the
//back, or a retake), so the viewer keeps a single page on the stage and
//walks the set with the arrows, the arrow keys or a click on the page
//number list. Showing the paper itself is the point: the mark above it is
//only the summary.
function GradePaperViewer({
    subject,
    termLabel,
    papers = [],
    index = 0,
    onIndexChange,
    onClose
}) {
    const total = papers.length;

    //the viewer owns the keyboard while it is open; the term dialog behind
    //it stops listening (see GradeDetailPopup)
    useEffect(() => {
        const handleKey = (event) => {
            if (event.key === "Escape") {
                onClose();
                return;
            }

            if (total < 2) {
                return;
            }

            if (event.key === "ArrowRight") {
                onIndexChange((index + 1) % total);
            }

            if (event.key === "ArrowLeft") {
                onIndexChange(
                    (index - 1 + total) % total
                );
            }
        };

        window.addEventListener("keydown", handleKey);

        return () =>
            window.removeEventListener(
                "keydown",
                handleKey
            );
    }, [index, total, onClose, onIndexChange]);

    const paper = papers[index];

    if (!paper) {
        return null;
    }

    //a click on the dark surround closes this viewer and nothing else: the
    //term dialog behind it stays open
    const handleBackdrop = (event) => {
        event.stopPropagation();

        onClose();
    };

    return (
        <div
            className="grd-paper-overlay"
            onClick={handleBackdrop}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label={`${subject} ${termLabel} marked paper`}
                onClick={(event) =>
                    event.stopPropagation()
                }
                className="grd-paper"
            >
                <div className="grd-paper-head">

                    <div className="min-w-0">
                        <p className="grd-paper-kicker">
                            {subject} · {termLabel}
                        </p>

                        <h3 className="grd-paper-title">
                            Marked test paper
                        </h3>
                    </div>

                    <div className="grd-paper-tools">

                        <span className="grd-paper-count">
                            Page {index + 1} of {total}
                        </span>

                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close the marked paper"
                            className="crm-modal-close"
                        >
                            <X size={20} />
                        </button>

                    </div>

                </div>

                <div className="grd-paper-stage">

                    {total > 1 && (
                        <button
                            type="button"
                            onClick={() =>
                                onIndexChange(
                                    (index - 1 + total) % total
                                )
                            }
                            aria-label="Previous page"
                            className="grd-paper-arrow grd-paper-arrow-prev"
                        >
                            <ArrowLeft size={18} />
                        </button>
                    )}

                    <img
                        src={paper.image}
                        alt={`${subject} ${termLabel} marked paper, page ${index + 1}`}
                        className="grd-paper-image"
                    />

                    {total > 1 && (
                        <button
                            type="button"
                            onClick={() =>
                                onIndexChange(
                                    (index + 1) % total
                                )
                            }
                            aria-label="Next page"
                            className="grd-paper-arrow grd-paper-arrow-next"
                        >
                            <ArrowRight size={18} />
                        </button>
                    )}

                </div>

                <div className="grd-paper-foot">

                    <p className="grd-paper-note">
                        The paper your teacher marked
                        {total > 1
                            ? " — use the arrows to read each page."
                            : "."}
                    </p>

                    {total > 1 && (
                        <div className="grd-paper-pages">

                            {papers.map(
                                (page, pageIndex) => (
                                    <button
                                        key={page.id}
                                        type="button"
                                        onClick={() =>
                                            onIndexChange(
                                                pageIndex
                                            )
                                        }
                                        aria-label={`Go to page ${pageIndex + 1}`}
                                        aria-current={
                                            pageIndex === index
                                                ? "true"
                                                : undefined
                                        }
                                        className={`grd-paper-page ${
                                            pageIndex === index
                                                ? "grd-paper-page-active"
                                                : ""
                                        }`}
                                    >
                                        {pageIndex + 1}
                                    </button>
                                )
                            )}

                        </div>
                    )}

                </div>

            </div>
        </div>
    );
}

export default GradePaperViewer;
