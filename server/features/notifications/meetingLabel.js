//The badge label for a resolved meeting moment, read against today so
//"Today" and "Tomorrow" mean what they say on the day the card is seen
//rather than on the day the AI happened to run. The message's own posted
//date is what the resolution used (see extractMeetingNotification), so a
//meeting announced "tomorrow" is dated from the day the teacher wrote it.
function meetingDateLabel(date) {
    if (
        !(date instanceof Date) ||
        Number.isNaN(date.getTime())
    ) {
        return '';
    }

    const startOfDay = (value) =>
        new Date(
            value.getFullYear(),
            value.getMonth(),
            value.getDate()
        );

    const days = Math.round(
        (startOfDay(date) - startOfDay(new Date())) /
            86400000
    );

    const time = date.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit'
    });

    if (days === 0) {
        return `Today, ${time}`;
    }

    if (days === 1) {
        return `Tomorrow, ${time}`;
    }

    if (days === -1) {
        return `Yesterday, ${time}`;
    }

    if (days > 1 && days < 7) {
        return `${date.toLocaleDateString('en-US', {
            weekday: 'long'
        })}, ${time}`;
    }

    return `${date.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric'
    })}, ${time}`;
}

module.exports = meetingDateLabel;
